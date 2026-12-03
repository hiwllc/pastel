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

  it('transcodes AIFF tracks to WAV and serves the requested Range', async () => {
    const findById = vi.fn(() => ({ path: '/music/track.aiff' }))
    const repository = createRepository(findById)
    const readAudioFile = vi.fn(async () => Buffer.from('raw-aiff-bytes'))
    const transcodeAiff = vi.fn(() => Buffer.from('0123456789'))
    const handler = createMediaProtocolHandler({
      repository,
      readAudioFile,
      transcodeAiff,
    })

    const request = new Request(buildMediaUrl(7), {
      headers: { range: 'bytes=2-4' },
    })
    const response = await handler(request)

    expect(readAudioFile).toHaveBeenCalledWith('/music/track.aiff')
    expect(transcodeAiff).toHaveBeenCalledWith(Buffer.from('raw-aiff-bytes'))
    expect(response.status).toBe(206)
    expect(response.headers.get('content-type')).toBe('audio/wav')
    expect(response.headers.get('content-range')).toBe('bytes 2-4/10')
    expect(await response.text()).toBe('234')
  })

  it('reuses a cached AIFF transcode instead of transcoding again', async () => {
    const findById = vi.fn(() => ({ path: '/music/track.aiff' }))
    const repository = createRepository(findById)
    const readAudioFile = vi.fn(async () => Buffer.from('raw-aiff-bytes'))
    const transcodeAiff = vi.fn(() => Buffer.from('0123456789'))
    const handler = createMediaProtocolHandler({
      repository,
      readAudioFile,
      transcodeAiff,
    })

    await handler(new Request(buildMediaUrl(7)))
    await handler(new Request(buildMediaUrl(7)))

    expect(readAudioFile).toHaveBeenCalledOnce()
    expect(transcodeAiff).toHaveBeenCalledOnce()
  })

  it('responds with 415 when the AIFF transcode fails', async () => {
    const findById = vi.fn(() => ({ path: '/music/track.aiff' }))
    const repository = createRepository(findById)
    const readAudioFile = vi.fn(async () => Buffer.from('raw-aiff-bytes'))
    const transcodeAiff = vi.fn(() => {
      throw new Error('unsupported AIFC variant')
    })
    const handler = createMediaProtocolHandler({
      repository,
      readAudioFile,
      transcodeAiff,
    })

    const response = await handler(new Request(buildMediaUrl(7)))

    expect(response.status).toBe(415)
  })
})
