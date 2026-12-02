import type { CloudPlaylist, CloudTrack } from '@pastel/shared'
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
import { flushActivity, recordLikeToggle, recordPlay } from './activity'
import { ApiRequestError } from './api'
import { type CoverCache, createCoverCache } from './covers'
import { type LocalDb, openLocalDb } from './db'
import { useSession } from './session-context'
import { readLibrary, syncLibrary } from './sync'

// Com o app na tela, busca novidades a cada 10 s (curtiu no desktop, aparece
// aqui). Em segundo plano, nada: a música continua, o sync espera voltar
const POLL_INTERVAL_MS = 10_000

type LibraryContextValue = {
  db: LocalDb | null
  tracks: Array<CloudTrack>
  tracksById: Map<string, CloudTrack>
  playlists: Array<CloudPlaylist>
  isLoading: boolean
  isSyncing: boolean
  lastSyncedAt: number | null
  syncError: string | null
  sync: () => Promise<void>
  toggleLiked: (trackId: string) => void
  // Começou a tocar: entra nas tocadas recentemente (também no desktop)
  markPlayed: (trackId: string) => void
  // null até o banco abrir
  coverCache: CoverCache | null
}

const LibraryContext = createContext<LibraryContextValue | null>(null)

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { api, signOut } = useSession()
  const [db, setDb] = useState<LocalDb | null>(null)
  const [tracks, setTracks] = useState<Array<CloudTrack>>([])
  const [allTracksById, setAllTracksById] = useState<Map<string, CloudTrack>>(
    () => new Map(),
  )
  const [playlists, setPlaylists] = useState<Array<CloudPlaylist>>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSyncing, setIsSyncing] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  const syncing = useRef<Promise<void> | null>(null)

  const refresh = useCallback(async (database: LocalDb) => {
    const library = await readLibrary(database)
    setTracks(library.tracks)
    setPlaylists(library.playlists)
    setAllTracksById(new Map(library.tracks.map((track) => [track.id, track])))
  }, [])

  // `quiet`: a busca automática não mostra "sincronizando" a cada 10 s
  const runSync = useCallback(
    async (quiet: boolean) => {
      if (!db || !api) {
        return
      }
      // Uma por vez: o foco da janela e o botão podem pedir juntos
      if (syncing.current) {
        return syncing.current
      }

      syncing.current = (async () => {
        if (!quiet) setIsSyncing(true)
        try {
          const changes = await syncLibrary(api, db)
          // Sem novidade, não redesenha a lista nem reconfere os downloads
          if (!quiet || changes.tracks > 0 || changes.playlists > 0) {
            await refresh(db)
          }
          setLastSyncedAt(Date.now())
          setSyncError(null)
        } catch (error) {
          // Token revogado (pelo desktop ou expirado): volta pro pareamento
          if (error instanceof ApiRequestError && error.status === 401) {
            signOut()
            return
          }
          setSyncError(
            error instanceof ApiRequestError && error.status === 0
              ? 'Sem internet: mostrando a última cópia.'
              : 'Não deu pra sincronizar agora.',
          )
        } finally {
          setIsSyncing(false)
          syncing.current = null
        }
      })()
      return syncing.current
    },
    [db, api, refresh, signOut],
  )

  const sync = useCallback(() => runSync(false), [runSync])

  // Abre o banco e mostra a cópia local na hora; o sync vem depois
  useEffect(() => {
    let cancelled = false
    void openLocalDb().then(async (database) => {
      if (cancelled) return
      await refresh(database)
      setDb(database)
      setIsLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [refresh])

  useEffect(() => {
    if (db) {
      void sync()
    }
  }, [db, sync])

  useEffect(() => {
    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void runSync(true)
      }
    }
    const interval = setInterval(syncIfVisible, POLL_INTERVAL_MS)
    document.addEventListener('visibilitychange', syncIfVisible)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', syncIfVisible)
    }
  }, [runSync])

  // Grava no celular, atualiza a tela e tenta mandar já; sem internet, vai no
  // próximo sync
  const applyActivity = useCallback(
    async (record: typeof recordPlay, trackId: string) => {
      if (!db) return
      const updated = await record(db, trackId)
      if (!updated) return
      setTracks((current) =>
        current.map((track) => (track.id === trackId ? updated : track)),
      )
      setAllTracksById((current) => new Map(current).set(trackId, updated))
      if (api) await flushActivity(api, db)
    },
    [db, api],
  )

  const toggleLiked = useCallback(
    (trackId: string) =>
      void applyActivity(recordLikeToggle, trackId).catch(() => {}),
    [applyActivity],
  )
  const markPlayed = useCallback(
    (trackId: string) =>
      void applyActivity(recordPlay, trackId).catch(() => {}),
    [applyActivity],
  )

  const coverCache = useMemo(
    () => (db && api ? createCoverCache({ api, db }) : null),
    [db, api],
  )

  const value = useMemo(
    () => ({
      coverCache,
      db,
      tracks,
      tracksById: allTracksById,
      playlists,
      isLoading,
      isSyncing,
      lastSyncedAt,
      syncError,
      sync,
      toggleLiked,
      markPlayed,
    }),
    [
      coverCache,
      db,
      tracks,
      allTracksById,
      playlists,
      isLoading,
      isSyncing,
      lastSyncedAt,
      syncError,
      sync,
      toggleLiked,
      markPlayed,
    ],
  )

  return (
    <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
  )
}

export function useLibrary() {
  const context = useContext(LibraryContext)
  if (!context) {
    throw new Error('useLibrary precisa estar dentro de <LibraryProvider>')
  }
  return context
}
