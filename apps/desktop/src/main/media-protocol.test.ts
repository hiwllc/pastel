import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { buildMediaUrl } from '../shared/player'
import type { LibraryRepository } from './library-repository'
import { createMediaProtocolHandler } from './media-protocol'

function createRepository(
  findById: LibraryRepository['findById'] = vi.fn(() => undefined),
): LibraryRepository {
  return {
    list: vi.fn(() => ({ tracks: [], total: 0 })),
    findById,
    findCoverById: vi.fn(() => undefined),
    findTrackById: vi.fn(() => undefined),
    upsert: vi.fn(),
    deleteById: vi.fn(() => 0),
    toggleLiked: vi.fn(() => ({ likedAt: null })),
    recordPlay: vi.fn(),
    listRecentlyPlayed: vi.fn(() => []),
    listGenres: vi.fn(() => []),
    listFileStates: vi.fn(() => []),
    findThumbnailById: vi.fn(() => undefined),
    saveThumbnail: vi.fn(),
    listRecommendationCandidates: vi.fn(() => []),
    deleteAll: vi.fn(() => 0),
  }
}

function readableFrom(text: string) {
  return Readable.from([Buffer.from(text)])
}

describe('media protocol handler', () => {
  it('responds with 404 when the track is not found', async () => {
    const repository = createRepository()
    const statFile = vi.fn()
    const createFileStream = vi.fn()
    const handler = createMediaProtocolHandler({
      repository,
      statFile,
      createFileStream,
    })

    const response = await handler(new Request(buildMediaUrl(1)))

    expect(response.status).toBe(404)
    expect(statFile).not.toHaveBeenCalled()
  })

  it('streams the requested byte range and reports Content-Range/Content-Type', async () => {
    const findById = vi.fn(() => ({ path: '/music/track.flac' }))
    const repository = createRepository(findById)
    const statFile = vi.fn(async () => ({ size: 100 }))
    const createFileStream = vi.fn(() => readableFrom('range-bytes'))
    const handler = createMediaProtocolHandler({
      repository,
      statFile,
      createFileStream,
    })

    const request = new Request(buildMediaUrl(42), {
      headers: { range: 'bytes=0-9' },
    })
    const response = await handler(request)

    expect(findById).toHaveBeenCalledWith(42)
    expect(createFileStream).toHaveBeenCalledWith('/music/track.flac', {
      start: 0,
      end: 9,
    })
    expect(response.status).toBe(206)
    expect(response.headers.get('content-type')).toBe('audio/flac')
    expect(response.headers.get('content-range')).toBe('bytes 0-9/100')
    expect(response.headers.get('content-length')).toBe('10')
  })

  it('serves the whole file with Content-Length when the request has no Range', async () => {
    const findById = vi.fn(() => ({ path: '/music/track.mp3' }))
    const repository = createRepository(findById)
    const statFile = vi.fn(async () => ({ size: 11 }))
    const createFileStream = vi.fn((_path, range) =>
      readableFrom('full-bytes'.slice(range.start, range.end + 1)),
    )
    const handler = createMediaProtocolHandler({
      repository,
      statFile,
      createFileStream,
    })

    const response = await handler(new Request(buildMediaUrl(1)))

    expect(createFileStream).toHaveBeenCalledWith('/music/track.mp3', {
      start: 0,
      end: 10,
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('audio/mpeg')
    expect(response.headers.get('content-length')).toBe('11')
    expect(response.headers.get('content-range')).toBeNull()
  })

  it('converts only the requested Range of an AIFF track to WAV', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'pastelplay-media-'))
    const path = join(directory, 'track.aiff')
    // 16 bits, mono, 44100 Hz, duas amostras
    await writeFile(
      path,
      Buffer.from(
        '464f524d0000003241494646' +
          '434f4d4d0000001200010000000200' +
          '10400eac44000000000000' +
          '53534e440000000c000000000000000001020304',
        'hex',
      ),
    )
    const handler = createMediaProtocolHandler({
      repository: createRepository(vi.fn(() => ({ path }))),
    })

    try {
      const response = await handler(
        new Request(buildMediaUrl(7), { headers: { range: 'bytes=44-46' } }),
      )

      expect(response.status).toBe(206)
      expect(response.headers.get('content-type')).toBe('audio/wav')
      expect(response.headers.get('content-range')).toBe('bytes 44-46/48')
      expect(Buffer.from(await response.arrayBuffer())).toEqual(
        Buffer.from([2, 1, 4]),
      )
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('responds with 415 when the AIFF cannot be read', async () => {
    const handler = createMediaProtocolHandler({
      repository: createRepository(
        vi.fn(() => ({ path: '/does/not/exist.aiff' })),
      ),
    })

    const response = await handler(new Request(buildMediaUrl(7)))

    expect(response.status).toBe(415)
  })
})
