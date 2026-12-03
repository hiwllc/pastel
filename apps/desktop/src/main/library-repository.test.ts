import { describe, expect, it, vi } from 'vitest'
import type { AppDatabase } from './database'
import { trackCovers, tracks } from './database/schema'
import { createLibraryRepository } from './library-repository'

describe('library repository', () => {
  it('returns a page of tracks along with the total count', () => {
    const row = {
      id: 1,
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      coverMimeType: null,
      duration: 120000,
      format: 'MPEG',
      fileSize: 1024,
      modifiedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    }
    const all = vi
      .fn()
      .mockReturnValueOnce([row])
      .mockReturnValueOnce([{ total: 1 }])
    const offset = vi.fn(() => ({ all }))
    const limit = vi.fn(() => ({ offset }))
    const orderBy = vi.fn(() => ({ limit }))
    const whereForRows = vi.fn(() => ({ orderBy }))
    const whereForCount = vi.fn(() => ({ all }))
    const select = vi
      .fn()
      .mockReturnValueOnce({ from: vi.fn(() => ({ where: whereForRows })) })
      .mockReturnValueOnce({ from: vi.fn(() => ({ where: whereForCount })) })
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    expect(repository.list({ limit: 50, offset: 0 })).toEqual({
      total: 1,
      tracks: [{ ...row, coverUrl: null }],
    })
    expect(limit).toHaveBeenCalledWith(50)
    expect(offset).toHaveBeenCalledWith(0)
    expect(whereForRows).toHaveBeenCalledWith(undefined)
    expect(select).not.toHaveBeenCalledWith(
      expect.objectContaining({ coverData: expect.anything() }),
    )
  })

  it('builds an on-demand pastel-cover:// URL for tracks that have a cover, without selecting the cover bytes', () => {
    const row = {
      id: 1,
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      coverMimeType: 'image/jpeg',
      duration: 120000,
      format: 'MPEG',
      fileSize: 1024,
      modifiedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    }
    const all = vi
      .fn()
      .mockReturnValueOnce([row])
      .mockReturnValueOnce([{ total: 1 }])
    const offset = vi.fn(() => ({ all }))
    const limit = vi.fn(() => ({ offset }))
    const orderBy = vi.fn(() => ({ limit }))
    const whereForRows = vi.fn(() => ({ orderBy }))
    const whereForCount = vi.fn(() => ({ all }))
    const select = vi
      .fn()
      .mockReturnValueOnce({ from: vi.fn(() => ({ where: whereForRows })) })
      .mockReturnValueOnce({ from: vi.fn(() => ({ where: whereForCount })) })
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    expect(repository.list({ limit: 50, offset: 0 })).toEqual({
      total: 1,
      tracks: [{ ...row, coverUrl: 'pastel-cover://track/1' }],
    })
  })

  it('finds the cover bytes and mime type of a track by id', () => {
    const get = vi.fn(() => ({
      coverData: Buffer.from([1, 2, 3]),
      coverMimeType: 'image/png',
    }))
    const where = vi.fn(() => ({ get }))
    const leftJoin = vi.fn(() => ({ where }))
    const from = vi.fn(() => ({ leftJoin }))
    const select = vi.fn(() => ({ from }))
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    expect(repository.findCoverById(1)).toEqual({
      coverData: Buffer.from([1, 2, 3]),
      coverMimeType: 'image/png',
    })
    expect(from).toHaveBeenCalledWith(tracks)
  })

  it('filters by title or artist when a search term is provided', () => {
    const all = vi
      .fn()
      .mockReturnValueOnce([])
      .mockReturnValueOnce([{ total: 0 }])
    const offset = vi.fn(() => ({ all }))
    const limit = vi.fn(() => ({ offset }))
    const orderBy = vi.fn(() => ({ limit }))
    const whereForRows = vi.fn((_condition: unknown) => ({ orderBy }))
    const whereForCount = vi.fn((_condition: unknown) => ({ all }))
    const select = vi
      .fn()
      .mockReturnValueOnce({ from: vi.fn(() => ({ where: whereForRows })) })
      .mockReturnValueOnce({ from: vi.fn(() => ({ where: whereForCount })) })
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    repository.list({ limit: 50, offset: 0, search: 'trance' })

    expect(whereForRows.mock.calls[0]?.[0]).not.toBeUndefined()
    expect(whereForCount.mock.calls[0]?.[0]).not.toBeUndefined()
  })

  it('filters by liked tracks when onlyLiked is set', () => {
    const all = vi
      .fn()
      .mockReturnValueOnce([])
      .mockReturnValueOnce([{ total: 0 }])
    const offset = vi.fn(() => ({ all }))
    const limit = vi.fn(() => ({ offset }))
    const orderBy = vi.fn(() => ({ limit }))
    const whereForRows = vi.fn((_condition: unknown) => ({ orderBy }))
    const whereForCount = vi.fn((_condition: unknown) => ({ all }))
    const select = vi
      .fn()
      .mockReturnValueOnce({ from: vi.fn(() => ({ where: whereForRows })) })
      .mockReturnValueOnce({ from: vi.fn(() => ({ where: whereForCount })) })
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    repository.list({ limit: 50, offset: 0, onlyLiked: true })

    expect(whereForRows.mock.calls[0]?.[0]).not.toBeUndefined()
  })

  it('likes a track that is not liked yet', () => {
    const get = vi.fn(() => ({ likedAt: null }))
    const selectWhere = vi.fn(() => ({ get }))
    const selectFrom = vi.fn(() => ({ where: selectWhere }))
    const select = vi.fn(() => ({ from: selectFrom }))
    const run = vi.fn()
    const updateWhere = vi.fn(() => ({ run }))
    const set = vi.fn(() => ({ where: updateWhere }))
    const update = vi.fn(() => ({ set }))
    const database = { select, update } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    const result = repository.toggleLiked(1)

    expect(result.likedAt).toEqual(expect.any(Number))
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ likedAt: expect.any(Number) }),
    )
  })

  it('unlikes an already liked track', () => {
    const get = vi.fn(() => ({ likedAt: 12345 }))
    const selectWhere = vi.fn(() => ({ get }))
    const selectFrom = vi.fn(() => ({ where: selectWhere }))
    const select = vi.fn(() => ({ from: selectFrom }))
    const run = vi.fn()
    const updateWhere = vi.fn(() => ({ run }))
    const set = vi.fn(() => ({ where: updateWhere }))
    const update = vi.fn(() => ({ set }))
    const database = { select, update } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    const result = repository.toggleLiked(1)

    expect(result).toEqual({ likedAt: null })
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ likedAt: null }))
  })

  it('finds a track path by id', () => {
    const get = vi.fn(() => ({ path: '/music/track.mp3' }))
    const where = vi.fn(() => ({ get }))
    const from = vi.fn(() => ({ where }))
    const select = vi.fn(() => ({ from }))
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    expect(repository.findById(1)).toEqual({ path: '/music/track.mp3' })
    expect(from).toHaveBeenCalledWith(tracks)
  })

  it('finds a full track by id, without a cover url when it has no cover', () => {
    const row = {
      id: 1,
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      coverMimeType: null,
      duration: 120000,
      format: 'MPEG',
      fileSize: 1024,
      modifiedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    }
    const get = vi.fn(() => row)
    const where = vi.fn(() => ({ get }))
    const from = vi.fn(() => ({ where }))
    const select = vi.fn(() => ({ from }))
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    expect(repository.findTrackById(1)).toEqual({ ...row, coverUrl: null })
    expect(from).toHaveBeenCalledWith(tracks)
  })

  it('finds a full track by id, with a pastel-cover:// url when it has a cover', () => {
    const row = {
      id: 1,
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      coverMimeType: 'image/jpeg',
      duration: 120000,
      format: 'MPEG',
      fileSize: 1024,
      modifiedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    }
    const get = vi.fn(() => row)
    const where = vi.fn(() => ({ get }))
    const from = vi.fn(() => ({ where }))
    const select = vi.fn(() => ({ from }))
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    expect(repository.findTrackById(1)).toEqual({
      ...row,
      coverUrl: 'pastel-cover://track/1',
    })
  })

  it('returns undefined when finding a full track by an id that does not exist', () => {
    const get = vi.fn(() => undefined)
    const where = vi.fn(() => ({ get }))
    const from = vi.fn(() => ({ where }))
    const select = vi.fn(() => ({ from }))
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    expect(repository.findTrackById(999)).toBeUndefined()
  })

  it('deletes a single track by id', () => {
    const run = vi.fn(() => ({ changes: 1 }))
    const where = vi.fn(() => ({ run }))
    const deleteFrom = vi.fn(() => ({ where }))
    const database = { delete: deleteFrom } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    expect(repository.deleteById(1)).toBe(1)

    expect(deleteFrom).toHaveBeenCalledWith(tracks)
  })

  it('deletes every persisted track', () => {
    const run = vi.fn(() => ({ changes: 3 }))
    const deleteFrom = vi.fn(() => ({ run }))
    const database = { delete: deleteFrom } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    expect(repository.deleteAll()).toBe(3)

    expect(deleteFrom).toHaveBeenCalledWith(tracks)
    expect(run).toHaveBeenCalledOnce()
  })

  it('upserts by path and stores the cover in its own table', () => {
    const get = vi.fn(() => ({ id: 7 }))
    const run = vi.fn()
    const onConflictDoUpdate = vi.fn((_config: unknown) => ({
      returning: () => ({ get }),
      run,
    }))
    const values = vi.fn((_values: unknown) => ({ onConflictDoUpdate }))
    const insert = vi.fn((_table: unknown) => ({ values }))
    const where = vi.fn(() => ({ run }))
    const deleteFrom = vi.fn((_table: unknown) => ({ where }))
    const tx = { insert, delete: deleteFrom }
    const database = {
      transaction: (callback: (transaction: typeof tx) => void) => callback(tx),
    } as unknown as AppDatabase
    const repository = createLibraryRepository(database)
    const track = {
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      genre: null,
      coverData: Buffer.from([1, 2, 3]),
      coverMimeType: 'image/png',
      duration: 120000,
      format: 'MPEG',
      fileSize: 1024,
      modifiedAt: 1,
    }

    repository.upsert(track)

    expect(insert.mock.calls).toEqual([[tracks], [trackCovers]])
    expect(onConflictDoUpdate.mock.calls[0]?.[0]).toMatchObject({
      target: tracks.path,
      set: { coverMimeType: 'image/png' },
    })
    expect(values.mock.calls[0]?.[0]).not.toHaveProperty('coverData')
    expect(values).toHaveBeenLastCalledWith({
      trackId: 7,
      data: Buffer.from([1, 2, 3]),
    })
    // Capa nova invalida a miniatura antiga
    expect(onConflictDoUpdate.mock.calls[1]?.[0]).toMatchObject({
      set: { thumbnail: null },
    })

    repository.upsert({ ...track, coverData: null, coverMimeType: null })

    expect(deleteFrom).toHaveBeenCalledWith(trackCovers)
  })

  it('records a play timestamp for a track', () => {
    const run = vi.fn()
    const where = vi.fn(() => ({ run }))
    const set = vi.fn(() => ({ where }))
    const update = vi.fn(() => ({ set }))
    const database = { update } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    repository.recordPlay(1)

    expect(update).toHaveBeenCalledWith(tracks)
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ lastPlayedAt: expect.any(Number) }),
    )
    expect(where).toHaveBeenCalledOnce()
    expect(run).toHaveBeenCalledOnce()
  })

  it('lists recently played tracks ordered by lastPlayedAt desc', () => {
    const row = {
      id: 1,
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      genre: null,
      likedAt: null,
      lastPlayedAt: 1700,
      coverMimeType: null,
      duration: 120000,
      format: 'MPEG',
      fileSize: 1024,
      modifiedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    }
    const all = vi.fn(() => [row])
    const limit = vi.fn(() => ({ all }))
    const orderBy = vi.fn(() => ({ limit }))
    const where = vi.fn(() => ({ orderBy }))
    const from = vi.fn(() => ({ where }))
    const select = vi.fn(() => ({ from }))
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    expect(repository.listRecentlyPlayed(10)).toEqual([
      { ...row, coverUrl: null },
    ])
    expect(limit).toHaveBeenCalledWith(10)
    expect(where).toHaveBeenCalledOnce()
    expect(select).not.toHaveBeenCalledWith(
      expect.objectContaining({ coverData: expect.anything() }),
    )
  })
})
