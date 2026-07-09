import { describe, expect, it, vi } from 'vitest'
import type { AppDatabase } from './database'
import { tracks } from './database/schema'
import { createLibraryRepository } from './library-repository'

describe('library repository', () => {
  it('returns a page of tracks along with the total count', () => {
    const row = {
      id: 1,
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      coverData: null,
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
    const select = vi
      .fn()
      .mockReturnValueOnce({ from: vi.fn(() => ({ orderBy })) })
      .mockReturnValueOnce({ from: vi.fn(() => ({ all })) })
    const database = { select } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    const { coverData: _coverData, ...trackWithoutCover } = row

    expect(repository.list({ limit: 50, offset: 0 })).toEqual({
      total: 1,
      tracks: [{ ...trackWithoutCover, coverUrl: null }],
    })
    expect(limit).toHaveBeenCalledWith(50)
    expect(offset).toHaveBeenCalledWith(0)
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

  it('uses the track path as the upsert conflict target', () => {
    const run = vi.fn()
    const onConflictDoUpdate = vi.fn(() => ({ run }))
    const values = vi.fn(() => ({ onConflictDoUpdate }))
    const insert = vi.fn(() => ({ values }))
    const database = { insert } as unknown as AppDatabase
    const repository = createLibraryRepository(database)

    repository.upsert({
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      coverData: Buffer.from([1, 2, 3]),
      coverMimeType: 'image/png',
      duration: 120000,
      format: 'MPEG',
      fileSize: 1024,
      modifiedAt: 1,
    })

    expect(insert).toHaveBeenCalledWith(tracks)
    expect(onConflictDoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        target: tracks.path,
        set: expect.objectContaining({
          coverData: Buffer.from([1, 2, 3]),
          coverMimeType: 'image/png',
        }),
      }),
    )
    expect(run).toHaveBeenCalledOnce()
  })
})
