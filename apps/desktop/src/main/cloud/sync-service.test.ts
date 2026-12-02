import { describe, expect, it, vi } from 'vitest'
import type {
  CloudPlaylistStatus,
  CloudSyncStatus,
  CloudTrackStatus,
} from '../../shared/cloud'
import { type CloudApiClient, CloudApiError } from './api-client'
import type { CloudRepository, TrackForUpload } from './cloud-repository'
import { createCloudSyncService, playlistPin } from './sync-service'

const HASH = 'a'.repeat(64)
// Faixa 1 = HASH (testes antigos); as outras ganham um hash próprio
const hashOf = (id: number) =>
  id === 1 ? HASH : id.toString(16).padStart(64, '0')

const threeTracks = () => [makeTrack(1), makeTrack(2), makeTrack(3)]

function makeTrack(
  id: number,
  overrides: Partial<TrackForUpload> = {},
): TrackForUpload {
  return {
    id,
    path: `/music/${id}.aiff`,
    title: `Track ${id}`,
    artist: 'Artist',
    album: null,
    genre: 'House',
    duration: 180000,
    likedAt: null,
    likedChangedAt: null,
    lastPlayedAt: null,
    coverData: null,
    coverMimeType: null,
    contentHash: null,
    ...overrides,
  }
}

type MemoryPlaylist = {
  name: string
  cloudId: string | null
  status: CloudSyncStatus | null
  error: string | null
  trackIds: Array<number>
}

// Repositório em memória com o mesmo contrato do de Drizzle
function createMemoryRepository(
  rows: Array<TrackForUpload>,
  playlistRows: Record<number, Partial<MemoryPlaylist>> = {},
) {
  const tracks = new Map(rows.map((row) => [row.id, { ...row }]))
  const status = new Map<
    number,
    { status: CloudSyncStatus | null; error: string | null }
  >()
  const pins = new Set<string>()
  // "kind:remoteId", na ordem de inserção
  const pendingDeletes = new Set<string>()
  const playlists = new Map<number, MemoryPlaylist>(
    Object.entries(playlistRows).map(([id, row]) => [
      Number(id),
      {
        name: `Playlist ${id}`,
        cloudId: null,
        status: null,
        error: null,
        trackIds: [],
        ...row,
      },
    ]),
  )

  const repository: CloudRepository = {
    getTrackForUpload: (id) => tracks.get(id),
    getStatus: (id) => status.get(id)?.status ?? null,
    setContentHash: (id, hash) => {
      const track = tracks.get(id)
      if (track) track.contentHash = hash
    },
    setStatus: (id, value, error) => {
      status.set(id, { status: value, error })
    },
    listStatuses: () =>
      [...status.entries()]
        .filter(([, value]) => value.status !== null)
        .map(([trackId, value]) => ({
          trackId,
          status: value.status as CloudSyncStatus,
          error: value.error,
        })),
    listPendingIds: () =>
      [...status.entries()]
        .filter(
          ([, value]) =>
            value.status === 'queued' || value.status === 'uploading',
        )
        .map(([id]) => id),
    addPin: (trackId, reason) => {
      pins.add(`${trackId}:${reason}`)
    },
    removePin: (trackId, reason) => {
      pins.delete(`${trackId}:${reason}`)
    },
    listPinReasons: (trackId) =>
      [...pins]
        .filter((pin) => pin.startsWith(`${trackId}:`))
        .map((pin) => pin.slice(`${trackId}:`.length)),
    listAllPins: () =>
      [...pins].map((pin) => {
        const [trackId, ...rest] = pin.split(':')
        return { trackId: Number(trackId), reason: rest.join(':') }
      }),
    getError: (id) => status.get(id)?.error ?? null,
    countPins: (trackId) =>
      [...pins].filter((pin) => pin.startsWith(`${trackId}:`)).length,
    getPlaylistForSync: (id) => {
      const playlist = playlists.get(id)
      if (!playlist) return undefined
      return {
        id,
        name: playlist.name,
        cloudId: playlist.cloudId,
        tracks: playlist.trackIds
          .map((trackId) => tracks.get(trackId))
          .filter((track): track is TrackForUpload => track !== undefined)
          .map((track) => ({
            id: track.id,
            path: track.path,
            contentHash: track.contentHash,
          })),
      }
    },
    getPlaylistCloudId: (id) => playlists.get(id)?.cloudId ?? null,
    setPlaylistCloudId: (id, cloudId) => {
      const playlist = playlists.get(id)
      if (!playlist) return
      playlist.cloudId = cloudId
      if (cloudId === null) {
        playlist.status = null
        playlist.error = null
      }
    },
    setPlaylistStatus: (id, value, error) => {
      const playlist = playlists.get(id)
      if (playlist) {
        playlist.status = value
        playlist.error = error
      }
    },
    getPlaylistStatus: (id) => ({
      status: playlists.get(id)?.status ?? null,
      error: playlists.get(id)?.error ?? null,
    }),
    getPlaylistProgress: (id) => {
      const trackIds =
        playlists.get(id)?.trackIds.filter((trackId) => tracks.has(trackId)) ??
        []
      const of = (value: CloudSyncStatus) =>
        trackIds.filter((trackId) => status.get(trackId)?.status === value)
          .length
      return {
        total: trackIds.length,
        synced: of('synced'),
        failed: of('error'),
      }
    },
    listSyncedPlaylistIds: () =>
      [...playlists.entries()]
        .filter(([, playlist]) => playlist.cloudId !== null)
        .map(([id]) => id),
    listPendingPlaylistIds: () =>
      [...playlists.entries()]
        .filter(
          ([, playlist]) =>
            playlist.cloudId !== null &&
            (playlist.status === 'queued' || playlist.status === 'uploading'),
        )
        .map(([id]) => id),
    listSyncedPlaylistIdsWithTrack: (trackId) =>
      [...playlists.entries()]
        .filter(
          ([, playlist]) =>
            playlist.cloudId !== null && playlist.trackIds.includes(trackId),
        )
        .map(([id]) => id),
    addPendingDelete: (kind, remoteId) => {
      pendingDeletes.add(`${kind}:${remoteId}`)
    },
    removePendingDelete: (kind, remoteId) => {
      pendingDeletes.delete(`${kind}:${remoteId}`)
    },
    listPendingDeletes: () =>
      [...pendingDeletes].map((entry) => {
        const [kind, ...rest] = entry.split(':')
        return { kind: kind as 'track' | 'playlist', remoteId: rest.join(':') }
      }),
    listUploadedTrackHashes: () =>
      [...tracks.values()]
        .filter((track) => status.get(track.id)?.status && track.contentHash)
        .map((track) => track.contentHash as string),
    listPlaylistCloudIds: () =>
      [...playlists.values()]
        .filter((playlist) => playlist.cloudId !== null)
        .map((playlist) => playlist.cloudId as string),
    clearCloudState: ({ keepPendingDeletes = false } = {}) => {
      status.clear()
      pins.clear()
      if (!keepPendingDeletes) {
        pendingDeletes.clear()
      }
      for (const playlist of playlists.values()) {
        playlist.cloudId = null
        playlist.status = null
        playlist.error = null
      }
    },
  }

  return { repository, tracks, status, pins, playlists, pendingDeletes }
}

function createFakeClient() {
  return {
    putTrack: vi.fn(async (_id: string, _input: unknown) => ({})),
    requestUpload: vi.fn(async (_id: string, body: { kind: string }) => ({
      url: `https://storage/${body.kind}`,
      method: 'PUT',
      expiresAt: 0,
      headers: { 'content-type': 'audio/mp4' },
      key: `key-${body.kind}`,
    })),
    uploadToSignedUrl: vi.fn(async () => {}),
    completeUpload: vi.fn(async () => ({})),
    deleteTrack: vi.fn(async (_id: string) => {}),
    putPlaylist: vi.fn(
      async (
        _id: string,
        _input: { name: string; trackIds: Array<string> },
      ) => ({}),
    ),
    deletePlaylist: vi.fn(async (_id: string) => {}),
  }
}

function setup(
  rows: Array<TrackForUpload>,
  options: {
    connected?: boolean
    playlists?: Record<number, Partial<MemoryPlaylist>>
  } = {},
) {
  const memory = createMemoryRepository(rows, options.playlists)
  const client = createFakeClient()
  const events: Array<CloudTrackStatus> = []
  const playlistEvents: Array<CloudPlaylistStatus> = []
  const transcode = vi.fn(async () => {})
  const hashFile = vi.fn(async (path: string) =>
    hashOf(Number(path.replace(/\D/g, ''))),
  )
  const removeFile = vi.fn(async () => {})
  const service = createCloudSyncService({
    repository: memory.repository,
    getClient: async () =>
      options.connected === false
        ? null
        : (client as unknown as CloudApiClient),
    hashFile,
    transcode,
    tempDir: '/tmp/cloud',
    readFile: async () => new Uint8Array([1, 2, 3]),
    removeFile,
    notify: (event) => events.push(event),
    notifyPlaylist: (event) => playlistEvents.push(event),
    randomUUID: () => 'uuid-1',
    now: () => 1000,
  })
  return {
    ...memory,
    client,
    events,
    playlistEvents,
    transcode,
    hashFile,
    removeFile,
    service,
  }
}

// Deixa a fila começar a tarefa atual (pra simular algo "durante o envio")
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function deferred() {
  let release: () => void = () => {}
  const promise = new Promise<object>((resolve) => {
    release = () => resolve({})
  })
  return { promise, release: () => release() }
}

describe('cloud sync service: faixas', () => {
  it('uploads a track end to end: hash, metadata, compression, upload, confirmation', async () => {
    const { service, client, events, transcode, removeFile, status, tracks } =
      setup([makeTrack(1)])

    service.enqueueTrack(1)
    await service.whenIdle()

    expect(tracks.get(1)?.contentHash).toBe(HASH)
    expect(client.putTrack).toHaveBeenCalledWith(
      HASH,
      expect.objectContaining({
        title: 'Track 1',
        genre: 'House',
        durationMs: 180000,
      }),
    )
    expect(transcode).toHaveBeenCalledWith(
      '/music/1.aiff',
      `/tmp/cloud/${HASH}.m4a`,
    )
    expect(client.requestUpload).toHaveBeenCalledWith(HASH, {
      kind: 'audio',
      contentType: 'audio/mp4',
      sizeBytes: 3,
    })
    expect(client.completeUpload).toHaveBeenCalledWith(HASH, {
      kind: 'audio',
      key: 'key-audio',
    })
    expect(removeFile).toHaveBeenCalledWith(`/tmp/cloud/${HASH}.m4a`)
    expect(status.get(1)?.status).toBe('synced')
    expect(events.map((event) => event.stage ?? event.status)).toEqual([
      'queued',
      'preparing',
      'compressing',
      'uploading',
      'synced',
    ])
  })

  it('keeps processing after a resume with nothing pending (connect then upload)', async () => {
    const { service, status } = setup([makeTrack(1)])

    await service.resume()
    service.enqueueTrack(1)
    await service.whenIdle()

    expect(status.get(1)?.status).toBe('synced')
  })

  it('reuses the cached content hash instead of hashing again', async () => {
    const { service, hashFile } = setup([makeTrack(1, { contentHash: HASH })])

    service.enqueueTrack(1)
    await service.whenIdle()

    expect(hashFile).not.toHaveBeenCalled()
  })

  it('uploads the cover when it is a supported image within the size limit', async () => {
    const { service, client } = setup([
      makeTrack(1, {
        coverData: Buffer.from([9]),
        coverMimeType: 'image/jpeg',
      }),
      makeTrack(2, { coverData: Buffer.from([9]), coverMimeType: 'image/bmp' }),
    ])

    service.enqueueTrack(1)
    service.enqueueTrack(2)
    await service.whenIdle()

    const coverCalls = client.requestUpload.mock.calls.filter(
      ([, body]) => body.kind === 'cover',
    )
    expect(coverCalls).toHaveLength(1)
  })

  it('marks the track as error with a message when a step fails, and keeps going', async () => {
    const { service, client, status } = setup([makeTrack(1), makeTrack(2)])
    client.uploadToSignedUrl.mockRejectedValueOnce(new Error('storage down'))

    service.enqueueTrack(1)
    service.enqueueTrack(2)
    await service.whenIdle()

    expect(status.get(1)).toEqual({ status: 'error', error: 'storage down' })
    expect(status.get(2)?.status).toBe('synced')
  })

  it('explains a revoked device token', async () => {
    const { service, client, status } = setup([makeTrack(1)])
    client.putTrack.mockRejectedValueOnce(
      new CloudApiError(401, 'unauthorized', 'nope'),
    )

    service.enqueueTrack(1)
    await service.whenIdle()

    expect(status.get(1)?.error).toMatch(/desconectado da nuvem/)
  })

  it('does nothing new for a track that is already synced', async () => {
    const { service, client, pins } = setup([makeTrack(1)])

    service.enqueueTrack(1)
    await service.whenIdle()
    service.enqueueTrack(1, 'playlist:3')
    await service.whenIdle()

    expect(client.putTrack).toHaveBeenCalledTimes(1)
    expect(pins.size).toBe(2)
  })

  it('waits while disconnected and resumes pending tracks later', async () => {
    const memory = setup([makeTrack(1)], { connected: false })
    memory.service.enqueueTrack(1)
    await memory.service.whenIdle()
    expect(memory.status.get(1)?.status).toBe('queued')

    // Novo processo (app reaberto), agora conectado, mesmo estado persistido
    const client = createFakeClient()
    const service = createCloudSyncService({
      repository: memory.repository,
      getClient: async () => client as unknown as CloudApiClient,
      hashFile: async () => HASH,
      transcode: async () => {},
      tempDir: '/tmp/cloud',
      readFile: async () => new Uint8Array([1]),
      removeFile: async () => {},
      notify: () => {},
      notifyPlaylist: () => {},
      randomUUID: () => 'uuid-2',
      now: () => 1,
    })
    await service.resume()

    expect(memory.status.get(1)?.status).toBe('synced')
  })

  it('removes from the cloud only when no pin is left', async () => {
    const { service, client, status } = setup([makeTrack(1)])
    service.enqueueTrack(1)
    service.enqueueTrack(1, 'playlist:3')
    await service.whenIdle()

    await service.removeTrack(1)
    expect(client.deleteTrack).not.toHaveBeenCalled()
    expect(status.get(1)?.status).toBe('synced')

    await service.removeTrack(1, 'playlist:3')
    expect(client.deleteTrack).toHaveBeenCalledWith(HASH)
    expect(status.get(1)?.status).toBeNull()
  })

  it('drops a queued track from the queue when removed before upload', async () => {
    const { service, client, status } = setup([makeTrack(1), makeTrack(2)])
    const gate = deferred()
    client.putTrack.mockImplementationOnce(() => gate.promise)

    service.enqueueTrack(1)
    service.enqueueTrack(2)
    await tick()
    await service.removeTrack(2)
    gate.release()
    await service.whenIdle()

    expect(status.get(2)?.status).toBeNull()
    expect(client.putTrack).toHaveBeenCalledTimes(1)
  })

  it('undoes an upload that was removed while in flight', async () => {
    const { service, client, status } = setup([makeTrack(1)])
    const gate = deferred()
    client.putTrack.mockImplementationOnce(() => gate.promise)

    service.enqueueTrack(1)
    await tick()
    await service.removeTrack(1)
    gate.release()
    await service.whenIdle()

    expect(client.deleteTrack).toHaveBeenCalledWith(HASH)
    expect(status.get(1)?.status).toBeNull()
  })

  it('treats a 404 on delete as already removed', async () => {
    const { service, client, status } = setup([makeTrack(1)])
    service.enqueueTrack(1)
    await service.whenIdle()
    client.deleteTrack.mockRejectedValueOnce(
      new CloudApiError(404, 'not_found', 'gone'),
    )

    await service.removeTrack(1)

    expect(status.get(1)?.status).toBeNull()
  })
})

describe('cloud sync service: playlists', () => {
  it('syncs a playlist: manifest first with the hashes in order, then every track', async () => {
    const { service, client, playlists, pins, status } = setup(threeTracks(), {
      playlists: { 7: { name: 'Trance', trackIds: [3, 1, 2] } },
    })

    service.syncPlaylist(7)
    await service.whenIdle()

    expect(playlists.get(7)?.cloudId).toBe('uuid-1')
    expect(client.putPlaylist).toHaveBeenCalledWith('uuid-1', {
      name: 'Trance',
      trackIds: [hashOf(3), hashOf(1), hashOf(2)],
    })
    // Manifesto antes do primeiro envio de faixa
    expect(client.putPlaylist.mock.invocationCallOrder[0]).toBeLessThan(
      client.putTrack.mock.invocationCallOrder[0],
    )
    expect(client.putTrack).toHaveBeenCalledTimes(3)
    expect(playlists.get(7)?.status).toBe('synced')
    expect([...pins].sort()).toEqual([
      '1:playlist:7',
      '2:playlist:7',
      '3:playlist:7',
    ])
    expect(status.get(2)?.status).toBe('synced')
  })

  it('a change jumps ahead of the pending track uploads', async () => {
    const { service, client, playlists } = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1, 2, 3] } },
    })
    const gate = deferred()
    client.putTrack.mockImplementationOnce(() => gate.promise)

    service.syncPlaylist(7)
    await tick()
    await tick()
    // Faixa 1 enviando, 2 e 3 na fila; a playlist é reordenada
    playlists.get(7)?.trackIds.reverse()
    service.onPlaylistChanged(7)
    gate.release()
    await service.whenIdle()

    expect(client.putPlaylist).toHaveBeenCalledTimes(2)
    expect(client.putPlaylist.mock.calls[1][1].trackIds).toEqual([
      hashOf(3),
      hashOf(2),
      hashOf(1),
    ])
    // O segundo manifesto saiu antes da faixa 2
    const secondManifest = client.putPlaylist.mock.invocationCallOrder[1]
    const secondTrack = client.putTrack.mock.invocationCallOrder[1]
    expect(secondManifest).toBeLessThan(secondTrack)
  })

  it('follows tracks added and removed while synced', async () => {
    const { service, client, pins } = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1] } },
    })
    service.syncPlaylist(7)
    await service.whenIdle()

    service.onTrackAddedToPlaylist(7, 2)
    await service.whenIdle()
    expect(pins.has('2:playlist:7')).toBe(true)
    expect(client.putTrack).toHaveBeenCalledWith(hashOf(2), expect.anything())

    await service.onTrackRemovedFromPlaylist(7, 2)
    await service.whenIdle()
    expect(pins.has('2:playlist:7')).toBe(false)
    expect(client.deleteTrack).toHaveBeenCalledWith(hashOf(2))
  })

  it('ignores changes to playlists that are not synced', async () => {
    const { service, client } = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1] } },
    })

    service.onTrackAddedToPlaylist(7, 2)
    service.onPlaylistChanged(7)
    await service.onTrackRemovedFromPlaylist(7, 1)
    await service.whenIdle()

    expect(client.putPlaylist).not.toHaveBeenCalled()
    expect(client.putTrack).not.toHaveBeenCalled()
  })

  it('keeps a track that another reason still holds when the playlist stops syncing', async () => {
    const { service, client, playlists } = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1, 2] }, 8: { trackIds: [2] } },
    })
    service.enqueueTrack(1) // envio manual também
    service.syncPlaylist(7)
    service.syncPlaylist(8)
    await service.whenIdle()

    await service.unsyncPlaylist(7)
    await service.whenIdle()

    expect(client.deletePlaylist).toHaveBeenCalledWith('uuid-1')
    // 1 continua (envio manual), 2 continua (playlist 8)
    expect(client.deleteTrack).not.toHaveBeenCalled()
    expect(playlists.get(7)?.cloudId).toBeNull()
  })

  it('deleting a synced playlist deletes it in the cloud and releases its tracks', async () => {
    const { service, client } = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1, 2] } },
    })
    service.syncPlaylist(7)
    await service.whenIdle()

    const snapshot = service.snapshotPlaylist(7)
    expect(snapshot).toEqual({ cloudId: 'uuid-1', trackIds: [1, 2] })
    await service.onPlaylistDeleted(7, snapshot as NonNullable<typeof snapshot>)
    await service.whenIdle()

    expect(client.deletePlaylist).toHaveBeenCalledWith('uuid-1')
    expect(client.deleteTrack).toHaveBeenCalledTimes(2)
  })

  it('a track deleted from the library leaves the cloud and its playlists are resent', async () => {
    const { service, client, tracks, playlists } = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1, 2] } },
    })
    service.syncPlaylist(7)
    await service.whenIdle()

    const snapshot = service.snapshotTrack(2)
    // Simula o delete local com cascade
    tracks.delete(2)
    const playlist = playlists.get(7)
    if (playlist) playlist.trackIds = [1]
    service.onTrackDeleted(snapshot)
    await service.whenIdle()

    expect(client.deleteTrack).toHaveBeenCalledWith(hashOf(2))
    expect(client.putPlaylist).toHaveBeenLastCalledWith('uuid-1', {
      name: 'Playlist 7',
      trackIds: [HASH],
    })
  })

  it('leaves out tracks whose file cannot be read instead of failing the playlist', async () => {
    const { service, client, hashFile, playlists } = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1, 2] } },
    })
    hashFile.mockImplementation(async (path: string) => {
      if (path.includes('2')) throw new Error('ENOENT')
      return HASH
    })

    service.syncPlaylist(7)
    await service.whenIdle()

    expect(client.putPlaylist).toHaveBeenCalledWith('uuid-1', {
      name: 'Playlist 7',
      trackIds: [HASH],
    })
    expect(playlists.get(7)?.status).toBe('synced')
  })

  it('marks the playlist as error when the manifest upload fails', async () => {
    const { service, client, playlists, playlistEvents } = setup(
      threeTracks(),
      {
        playlists: { 7: { trackIds: [1] } },
      },
    )
    client.putPlaylist.mockRejectedValueOnce(new Error('offline'))

    service.syncPlaylist(7)
    await service.whenIdle()

    expect(playlists.get(7)).toMatchObject({
      status: 'error',
      error: 'offline',
    })
    expect(playlistEvents.at(-1)).toMatchObject({
      playlistId: 7,
      status: 'error',
      error: 'offline',
    })
  })

  it('resumes a pending playlist after reopening the app', async () => {
    const { service, client } = setup(threeTracks(), {
      playlists: { 7: { cloudId: 'uuid-9', status: 'queued', trackIds: [1] } },
    })

    await service.resume()
    await service.whenIdle()

    expect(client.putPlaylist).toHaveBeenCalledWith('uuid-9', expect.anything())
  })

  it('reports the track progress of each synced playlist as tracks finish', async () => {
    const { service, playlistEvents } = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1, 2] } },
    })

    service.syncPlaylist(7)
    await service.whenIdle()

    const progress = playlistEvents.map((event) => event.progress.synced)
    expect(progress).toContain(1)
    expect(playlistEvents.at(-1)).toMatchObject({
      status: 'synced',
      progress: { total: 2, synced: 2, failed: 0 },
    })
    expect(service.listPlaylistStatuses()).toEqual([
      {
        playlistId: 7,
        status: 'synced',
        error: null,
        progress: { total: 2, synced: 2, failed: 0 },
      },
    ])
  })

  it('reports why each track is in the cloud, also when only a reason changes', async () => {
    const { service, events } = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1] } },
    })

    service.enqueueTrack(1)
    await service.whenIdle()
    expect(events.at(-1)).toMatchObject({
      trackId: 1,
      status: 'synced',
      manual: true,
      playlistIds: [],
    })

    // Já na nuvem: entrar na playlist não reenvia, mas o motivo novo aparece
    service.syncPlaylist(7)
    await service.whenIdle()
    expect(events.at(-1)).toMatchObject({
      trackId: 1,
      status: 'synced',
      manual: true,
      playlistIds: [7],
    })

    // Tirar o envio manual: continua na nuvem pela playlist
    await service.removeTrack(1)
    expect(events.at(-1)).toMatchObject({
      trackId: 1,
      status: 'synced',
      manual: false,
      playlistIds: [7],
    })
    expect(service.listStatuses()).toEqual([
      {
        trackId: 1,
        status: 'synced',
        stage: null,
        error: null,
        manual: false,
        playlistIds: [7],
      },
    ])
  })

  it('reuses the playlist pin helper format', () => {
    expect(playlistPin(7)).toBe('playlist:7')
  })
})

describe('cloud sync service: remoções pendentes e reset', () => {
  // Mesmo estado gravado (repositório), novo processo: como reabrir o app
  function reopen(memory: ReturnType<typeof createMemoryRepository>) {
    const client = createFakeClient()
    const service = createCloudSyncService({
      repository: memory.repository,
      getClient: async () => client as unknown as CloudApiClient,
      hashFile: async (path: string) => hashOf(Number(path.replace(/\D/g, ''))),
      transcode: async () => {},
      tempDir: '/tmp/cloud',
      readFile: async () => new Uint8Array([1]),
      removeFile: async () => {},
      notify: () => {},
      notifyPlaylist: () => {},
      randomUUID: () => 'uuid-2',
      now: () => 2000,
    })
    return { client, service }
  }

  it('uma remoção que falha offline fica gravada e é refeita ao reabrir', async () => {
    const first = setup([makeTrack(1)])
    first.service.enqueueTrack(1)
    await first.service.whenIdle()
    first.client.deleteTrack.mockRejectedValueOnce(
      new CloudApiError(0, 'network', 'offline'),
    )

    await first.service.removeTrack(1)
    await first.service.whenIdle()

    // Some da interface na hora, mas a remoção continua pendente
    expect(first.status.get(1)?.status).toBeNull()
    expect([...first.pendingDeletes]).toEqual([`track:${HASH}`])

    const { client, service } = reopen(first)
    await service.resume()

    expect(client.deleteTrack).toHaveBeenCalledWith(HASH)
    expect(first.pendingDeletes.size).toBe(0)
  })

  it('404 na remoção conta como confirmada', async () => {
    const { service, client, pendingDeletes } = setup([makeTrack(1)])
    service.enqueueTrack(1)
    await service.whenIdle()
    client.deleteTrack.mockRejectedValueOnce(
      new CloudApiError(404, 'not_found', 'gone'),
    )

    await service.removeTrack(1)
    await service.whenIdle()

    expect(pendingDeletes.size).toBe(0)
  })

  it('reenviar a faixa cancela uma remoção antiga pendente dela', async () => {
    const memory = setup([makeTrack(1)])
    memory.service.enqueueTrack(1)
    await memory.service.whenIdle()
    memory.client.deleteTrack.mockRejectedValueOnce(
      new CloudApiError(0, 'network', 'offline'),
    )
    await memory.service.removeTrack(1)
    await memory.service.whenIdle()

    // Mudou de ideia e mandou de novo antes de reabrir o app
    memory.service.enqueueTrack(1)
    await memory.service.whenIdle()
    expect(memory.status.get(1)?.status).toBe('synced')
    expect(memory.pendingDeletes.size).toBe(0)

    const { client, service } = reopen(memory)
    await service.resume()
    expect(client.deleteTrack).not.toHaveBeenCalled()
  })

  it('a remoção de playlist também fica gravada até a API confirmar', async () => {
    const memory = setup([makeTrack(1)], {
      playlists: { 7: { trackIds: [1] } },
    })
    memory.service.syncPlaylist(7)
    await memory.service.whenIdle()
    memory.client.deletePlaylist.mockRejectedValueOnce(
      new CloudApiError(503, 'internal', 'fora'),
    )

    await memory.service.unsyncPlaylist(7)
    await memory.service.whenIdle()
    expect(memory.pendingDeletes.has('playlist:uuid-1')).toBe(true)

    const { client, service } = reopen(memory)
    await service.resume()
    expect(client.deletePlaylist).toHaveBeenCalledWith('uuid-1')
    expect(memory.pendingDeletes.size).toBe(0)
  })

  it('reset sem a caixinha limpa só o local e não mexe na nuvem', async () => {
    const memory = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1, 2] } },
    })
    memory.service.syncPlaylist(7)
    await memory.service.whenIdle()

    memory.service.resetLibrary({ removeFromCloud: false })
    await memory.service.whenIdle()

    expect(memory.client.deleteTrack).not.toHaveBeenCalled()
    expect(memory.client.deletePlaylist).not.toHaveBeenCalled()
    expect(memory.status.size).toBe(0)
    expect(memory.playlists.get(7)?.cloudId).toBeNull()
  })

  it('reset com a caixinha remove da nuvem tudo que este computador enviou', async () => {
    const memory = setup(threeTracks(), {
      playlists: { 7: { trackIds: [1, 2] } },
    })
    memory.service.syncPlaylist(7)
    memory.service.enqueueTrack(3)
    await memory.service.whenIdle()

    memory.service.resetLibrary({ removeFromCloud: true })
    await memory.service.whenIdle()

    expect(memory.client.deletePlaylist).toHaveBeenCalledWith('uuid-1')
    expect(
      memory.client.deleteTrack.mock.calls.map(([hash]) => hash).sort(),
    ).toEqual([hashOf(1), hashOf(2), hashOf(3)].sort())
    expect(memory.pendingDeletes.size).toBe(0)
  })

  it('reset com a caixinha offline: as remoções sobrevivem e rodam ao reabrir', async () => {
    const memory = setup([makeTrack(1)])
    memory.service.enqueueTrack(1)
    await memory.service.whenIdle()
    memory.client.deleteTrack.mockRejectedValue(
      new CloudApiError(0, 'network', 'offline'),
    )

    memory.service.resetLibrary({ removeFromCloud: true })
    await memory.service.whenIdle()
    // Simula o delete local da biblioteca depois do reset
    memory.tracks.clear()
    expect([...memory.pendingDeletes]).toEqual([`track:${HASH}`])

    const { client, service } = reopen(memory)
    await service.resume()
    expect(client.deleteTrack).toHaveBeenCalledWith(HASH)
  })

  it('desconectar descarta as remoções pendentes (eram da conta anterior)', async () => {
    const memory = setup([makeTrack(1)])
    memory.service.enqueueTrack(1)
    await memory.service.whenIdle()
    memory.client.deleteTrack.mockRejectedValueOnce(
      new CloudApiError(0, 'network', 'offline'),
    )
    await memory.service.removeTrack(1)
    await memory.service.whenIdle()

    memory.service.reset()

    expect(memory.pendingDeletes.size).toBe(0)
  })
})
