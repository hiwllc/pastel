import type { CloudPlaylist, CloudTrack } from '@pastel/shared'
import type { ApiClient } from './api'
import type { BlobStore } from './blob-store'
import type { LocalDb } from './db'
import { resolvePlaylistTracks } from './sync'

type FetchLike = (input: string) => Promise<Response>

export type DownloadState = {
  // trackId → bytes
  downloaded: Map<string, number>
  // Baixando agora
  currentTrackId: string | null
  queued: Array<string>
  // trackId → motivo (última tentativa)
  failed: Map<string, string>
}

// Faixas que as playlists marcadas como offline pedem (sem repetir, só as que
// já têm áudio na nuvem). Playlist que não existe mais é ignorada
export function wantedTracks(
  offlinePlaylistIds: Set<string>,
  playlists: Array<CloudPlaylist>,
  tracksById: Map<string, CloudTrack>,
): Array<CloudTrack> {
  const wanted = new Map<string, CloudTrack>()
  for (const playlist of playlists) {
    if (!offlinePlaylistIds.has(playlist.id)) continue
    for (const track of resolvePlaylistTracks(playlist, tracksById).tracks) {
      wanted.set(track.id, track)
    }
  }
  return [...wanted.values()]
}

// Mantém no celular exatamente as faixas pedidas: baixa o que falta, uma por
// vez (uma playlist grande não disputa banda com o que está tocando), e apaga o
// que saiu. reconcile() roda de novo a cada sync e a cada playlist marcada ou
// desmarcada, então mudanças feitas no desktop chegam sozinhas
export function createDownloadManager({
  api,
  db,
  store,
  fetch: fetchImpl = (input) => globalThis.fetch(input),
  now = Date.now,
  onChange,
}: {
  api: Pick<ApiClient, 'streamUrl' | 'coverUrl'>
  db: LocalDb
  store: BlobStore
  fetch?: FetchLike
  now?: () => number
  onChange: () => void
}) {
  const downloaded = new Map<string, number>()
  const failed = new Map<string, string>()
  let queue: Array<CloudTrack> = []
  let wanted = new Set<string>()
  let currentTrackId: string | null = null
  let draining: Promise<void> | null = null

  const fetchBlob = async (url: string) => {
    const response = await fetchImpl(url)
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    return response.blob()
  }

  const downloadOne = async (track: CloudTrack) => {
    const signed = await api.streamUrl(track.id)
    const audio = await fetchBlob(signed.url)

    // Desmarcada enquanto baixava: descarta
    if (!wanted.has(track.id)) return

    await store.put('audio', track.id, audio)
    if (track.hasCover) {
      try {
        const cover = await api.coverUrl(track.id)
        await store.put('cover', track.id, await fetchBlob(cover.url))
      } catch {
        // Capa é opcional: sem ela, o app mostra o ícone padrão
      }
    }
    await db.put('downloads', {
      trackId: track.id,
      bytes: audio.size,
      downloadedAt: now(),
    })
    downloaded.set(track.id, audio.size)
  }

  const remove = async (trackId: string) => {
    downloaded.delete(trackId)
    await Promise.all([
      store.delete('audio', trackId),
      store.delete('cover', trackId),
      db.delete('downloads', trackId),
    ])
  }

  const drain = (): Promise<void> => {
    if (draining) return draining
    draining = (async () => {
      while (queue.length > 0) {
        const track = queue.shift() as CloudTrack
        currentTrackId = track.id
        onChange()
        try {
          await downloadOne(track)
          failed.delete(track.id)
        } catch (error) {
          // Offline ou CORS do bucket: tenta de novo no próximo reconcile
          failed.set(track.id, error instanceof Error ? error.message : 'erro')
        }
        currentTrackId = null
        onChange()
      }
    })().finally(() => {
      draining = null
    })
    return draining
  }

  return {
    // Lê o que já foi baixado (abrir o app)
    init: async () => {
      for (const record of await db.getAll('downloads')) {
        downloaded.set(record.trackId, record.bytes)
      }
      onChange()
    },

    reconcile: async (tracks: Array<CloudTrack>) => {
      wanted = new Set(tracks.map((track) => track.id))

      const extras = [...downloaded.keys()].filter((id) => !wanted.has(id))
      await Promise.all(extras.map(remove))
      for (const id of failed.keys()) {
        if (!wanted.has(id)) failed.delete(id)
      }

      queue = tracks.filter(
        (track) => !downloaded.has(track.id) && track.id !== currentTrackId,
      )
      onChange()
      if (queue.length > 0) {
        void drain()
      }
    },

    getState: (): DownloadState => ({
      downloaded: new Map(downloaded),
      currentTrackId,
      queued: queue.map((track) => track.id),
      failed: new Map(failed),
    }),

    isDownloaded: (trackId: string) => downloaded.has(trackId),

    getBlob: (kind: 'audio' | 'cover', trackId: string) =>
      downloaded.has(trackId)
        ? store.get(kind, trackId)
        : Promise.resolve(null),

    clearAll: async () => {
      queue = []
      wanted = new Set()
      failed.clear()
      downloaded.clear()
      await store.clear()
      await db.clear('downloads')
      onChange()
    },

    whenIdle: async () => {
      while (draining) await draining
    },
  }
}

export type DownloadManager = ReturnType<typeof createDownloadManager>
