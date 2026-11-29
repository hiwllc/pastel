import { describe, expect, it, vi } from 'vitest'
import type { CloudSyncStatus, CloudTrackStatus } from '../../shared/cloud'
import { type CloudApiClient, CloudApiError } from './api-client'
import type { CloudRepository, TrackForUpload } from './cloud-repository'
import { createCloudSyncService } from './sync-service'

const HASH = 'a'.repeat(64)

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
    lastPlayedAt: null,
    coverData: null,
    coverMimeType: null,
    contentHash: null,
    ...overrides,
  }
}

// Repositório em memória com o mesmo contrato do de Drizzle
function createMemoryRepository(rows: Array<TrackForUpload>) {
  const tracks = new Map(rows.map((row) => [row.id, { ...row }]))
  const status = new Map<
    number,
    { status: CloudSyncStatus | null; error: string | null }
  >()
  const pins = new Set<string>()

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
    countPins: (trackId) =>
      [...pins].filter((pin) => pin.startsWith(`${trackId}:`)).length,
    clearCloudState: () => {
      status.clear()
      pins.clear()
    },
  }

  return { repository, tracks, status, pins }
}

function createFakeClient() {
  return {
    putTrack: vi.fn(async () => ({})),
    requestUpload: vi.fn(async (_id: string, body: { kind: string }) => ({
      url: `https://storage/${body.kind}`,
      method: 'PUT',
      expiresAt: 0,
      headers: { 'content-type': 'audio/mp4' },
      key: `key-${body.kind}`,
    })),
    uploadToSignedUrl: vi.fn(async () => {}),
    completeUpload: vi.fn(async () => ({})),
    deleteTrack: vi.fn(async () => {}),
  }
}

function setup(
  rows: Array<TrackForUpload>,
  options: { connected?: boolean } = {},
) {
  const memory = createMemoryRepository(rows)
  const client = createFakeClient()
  const events: Array<CloudTrackStatus> = []
  const transcode = vi.fn(async () => {})
  const hashFile = vi.fn(async () => HASH)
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
    now: () => 1000,
  })
  return { ...memory, client, events, transcode, hashFile, removeFile, service }
}

describe('cloud sync service', () => {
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
    let release: () => void = () => {}
    client.putTrack.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({})
        }),
    )

    service.enqueueTrack(1)
    service.enqueueTrack(2)
    await new Promise((resolve) => setTimeout(resolve, 0))
    await service.removeTrack(2)
    release()
    await service.whenIdle()

    expect(status.get(2)?.status).toBeNull()
    expect(client.putTrack).toHaveBeenCalledTimes(1)
  })

  it('undoes an upload that was removed while in flight', async () => {
    const { service, client, status } = setup([makeTrack(1)])
    let release: () => void = () => {}
    client.putTrack.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({})
        }),
    )

    service.enqueueTrack(1)
    await new Promise((resolve) => setTimeout(resolve, 0))
    await service.removeTrack(1)
    release()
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
