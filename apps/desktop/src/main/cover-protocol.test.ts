import { describe, expect, it, vi } from 'vitest'
import { buildCoverUrl } from '../shared/cover'
import { createCoverProtocolHandler } from './cover-protocol'
import type { LibraryRepository } from './library-repository'

function createRepository(
  findCoverById: LibraryRepository['findCoverById'] = vi.fn(() => undefined),
): LibraryRepository {
  return {
    list: vi.fn(() => ({ tracks: [], total: 0 })),
    findById: vi.fn(() => undefined),
    findTrackById: vi.fn(() => undefined),
    findCoverById,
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

describe('cover protocol handler', () => {
  it('responds with 404 when the track has no cover', async () => {
    const repository = createRepository()
    const handler = createCoverProtocolHandler({ repository })

    const response = await handler(new Request(buildCoverUrl(1)))

    expect(response.status).toBe(404)
  })

  it('responds with 404 for an unparseable URL', async () => {
    const repository = createRepository()
    const handler = createCoverProtocolHandler({ repository })

    const response = await handler(new Request('pastel-cover://track/nope'))

    expect(response.status).toBe(404)
  })

  it('serves the cover bytes with the persisted mime type', async () => {
    const findCoverById = vi.fn(() => ({
      coverData: Buffer.from([1, 2, 3]),
      coverMimeType: 'image/jpeg',
    }))
    const repository = createRepository(findCoverById)
    const handler = createCoverProtocolHandler({ repository })

    const response = await handler(new Request(buildCoverUrl(42)))

    expect(findCoverById).toHaveBeenCalledWith(42)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/jpeg')
    expect(response.headers.get('content-length')).toBe('3')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3]),
    )
  })
})
