import { describe, expect, it, vi } from 'vitest'
import type { AppDatabase } from './database'
import { tracks } from './database/schema'
import { createLibraryRepository } from './library-repository'

describe('library repository', () => {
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
      duration: 120000,
      format: 'MPEG',
      fileSize: 1024,
      modifiedAt: 1,
    })

    expect(insert).toHaveBeenCalledWith(tracks)
    expect(onConflictDoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ target: tracks.path }),
    )
    expect(run).toHaveBeenCalledOnce()
  })
})
