import type { CloudPlaylist } from '@pastel/shared'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createCacheBlobStore } from './blob-store'
import {
  createDownloadManager,
  type DownloadManager,
  type DownloadState,
  wantedTracks,
} from './downloads'
import { useLibrary } from './library-context'
import { useSession } from './session-context'
import { resolvePlaylistTracks } from './sync'

export type PlaylistDownloadStatus = {
  total: number
  done: number
  bytes: number
  failed: number
  isDownloading: boolean
}

type DownloadsContextValue = {
  state: DownloadState
  totalBytes: number
  isOffline: (playlistId: string) => boolean
  setOffline: (playlistId: string, enabled: boolean) => Promise<void>
  playlistStatus: (playlist: CloudPlaylist) => PlaylistDownloadStatus
  isDownloaded: (trackId: string) => boolean
  // URL local (blob:) do arquivo baixado, ou null se não está no celular
  localUrl: (kind: 'audio' | 'cover', trackId: string) => Promise<string | null>
  clearAll: () => Promise<void>
}

const EMPTY_STATE: DownloadState = {
  downloaded: new Map(),
  currentTrackId: null,
  queued: [],
  failed: new Map(),
}

const DownloadsContext = createContext<DownloadsContextValue | null>(null)

export function DownloadsProvider({ children }: { children: ReactNode }) {
  const { api } = useSession()
  const { db, playlists, tracksById } = useLibrary()
  const [manager, setManager] = useState<DownloadManager | null>(null)
  const [state, setState] = useState<DownloadState>(EMPTY_STATE)
  const [offlineIds, setOfflineIds] = useState<Set<string> | null>(null)
  // blob: URLs já criadas (uma por arquivo, revogadas quando ele sai)
  const objectUrls = useRef(new Map<string, string>())

  useEffect(() => {
    if (!db || !api) return
    let cancelled = false
    const created = createDownloadManager({
      api,
      db,
      store: createCacheBlobStore(),
      onChange: () => {
        if (!cancelled) setState(created.getState())
      },
    })
    void (async () => {
      await created.init()
      const marked = await db.getAll('offlinePlaylists')
      if (cancelled) return
      setOfflineIds(new Set(marked.map((row) => row.playlistId)))
      setManager(created)
    })()
    return () => {
      cancelled = true
    }
  }, [db, api])

  // A cada sync (playlists/faixas mudaram) e a cada playlist marcada ou
  // desmarcada: deixa no celular exatamente o que as playlists offline pedem
  useEffect(() => {
    if (!manager || !offlineIds || !db) return
    // Playlist offline que saiu da nuvem (apagada ou dessincronizada no
    // desktop) deixa de ser offline
    const existing = new Set(playlists.map((playlist) => playlist.id))
    for (const id of offlineIds) {
      if (!existing.has(id)) void db.delete('offlinePlaylists', id)
    }
    void manager.reconcile(wantedTracks(offlineIds, playlists, tracksById))
  }, [manager, offlineIds, playlists, tracksById, db])

  // Arquivo que saiu do celular: libera a blob: URL dele
  useEffect(() => {
    for (const [key, url] of objectUrls.current) {
      const trackId = key.split(':')[1]
      if (!state.downloaded.has(trackId)) {
        URL.revokeObjectURL(url)
        objectUrls.current.delete(key)
      }
    }
  }, [state])

  const setOffline = useCallback(
    async (playlistId: string, enabled: boolean) => {
      if (!db) return
      if (enabled) {
        await db.put('offlinePlaylists', { playlistId, enabledAt: Date.now() })
        // Pede pro navegador não apagar os downloads quando faltar espaço
        void navigator.storage?.persist?.().catch(() => {})
      } else {
        await db.delete('offlinePlaylists', playlistId)
      }
      setOfflineIds((current) => {
        const next = new Set(current)
        if (enabled) next.add(playlistId)
        else next.delete(playlistId)
        return next
      })
    },
    [db],
  )

  const localUrl = useCallback(
    async (kind: 'audio' | 'cover', trackId: string) => {
      const key = `${kind}:${trackId}`
      const existing = objectUrls.current.get(key)
      if (existing) return existing
      const blob = await manager?.getBlob(kind, trackId)
      if (!blob) return null
      const url = URL.createObjectURL(blob)
      objectUrls.current.set(key, url)
      return url
    },
    [manager],
  )

  const playlistStatus = useCallback(
    (playlist: CloudPlaylist): PlaylistDownloadStatus => {
      const { tracks } = resolvePlaylistTracks(playlist, tracksById)
      let done = 0
      let bytes = 0
      let failed = 0
      let isDownloading = false
      for (const track of tracks) {
        const size = state.downloaded.get(track.id)
        if (size !== undefined) {
          done += 1
          bytes += size
        }
        if (state.failed.has(track.id)) failed += 1
        if (
          state.currentTrackId === track.id ||
          state.queued.includes(track.id)
        ) {
          isDownloading = true
        }
      }
      return { total: tracks.length, done, bytes, failed, isDownloading }
    },
    [state, tracksById],
  )

  const value = useMemo(() => {
    let totalBytes = 0
    for (const size of state.downloaded.values()) totalBytes += size
    return {
      state,
      totalBytes,
      isOffline: (playlistId: string) => offlineIds?.has(playlistId) ?? false,
      setOffline,
      playlistStatus,
      isDownloaded: (trackId: string) => state.downloaded.has(trackId),
      localUrl,
      clearAll: async () => {
        if (db) await db.clear('offlinePlaylists')
        setOfflineIds(new Set())
        await manager?.clearAll()
      },
    }
  }, [state, offlineIds, setOffline, playlistStatus, localUrl, manager, db])

  return (
    <DownloadsContext.Provider value={value}>
      {children}
    </DownloadsContext.Provider>
  )
}

export function useDownloads() {
  const context = useContext(DownloadsContext)
  if (!context) {
    throw new Error('useDownloads precisa estar dentro de <DownloadsProvider>')
  }
  return context
}
