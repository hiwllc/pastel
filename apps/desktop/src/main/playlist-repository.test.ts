import { describe, expect, it, vi } from 'vitest'
import type { AppDatabase } from './database'
import { playlists, playlistTracks, tracks } from './database/schema'
import { createPlaylistRepository } from './playlist-repository'

describe('playlist repository', () => {
  it('lists playlists with their track count', () => {
    const rows = [
      { id: 1, name: 'Trance', createdAt: 1, updatedAt: 1, trackCount: 3 },
    ]
    const all = vi.fn(() => rows)
    const orderBy = vi.fn(() => ({ all }))
    const groupBy = vi.fn(() => ({ orderBy }))
    const leftJoin = vi.fn(() => ({ groupBy }))
    const from = vi.fn(() => ({ leftJoin }))
    const select = vi.fn(() => ({ from }))
    const database = { select } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    expect(repository.list()).toEqual(rows)
    expect(from).toHaveBeenCalledWith(playlists)
    expect(leftJoin).toHaveBeenCalledWith(playlistTracks, expect.anything())
  })

  it('creates a playlist and returns it with a zero track count', () => {
    const run = vi.fn(() => ({ lastInsertRowid: 5, changes: 1 }))
    const values = vi.fn(() => ({ run }))
    const insert = vi.fn(() => ({ values }))
    const database = { insert } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    const result = repository.create('My Playlist')

    expect(result).toMatchObject({
      id: 5,
      name: 'My Playlist',
      trackCount: 0,
    })
    expect(insert).toHaveBeenCalledWith(playlists)
  })

  it('renames a playlist', () => {
    const run = vi.fn()
    const where = vi.fn(() => ({ run }))
    const set = vi.fn(() => ({ where }))
    const update = vi.fn(() => ({ set }))
    const database = { update } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    repository.rename(1, 'New name')

    expect(update).toHaveBeenCalledWith(playlists)
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'New name' }),
    )
  })

  it('removes a playlist (junction rows are cleaned up by the FK cascade)', () => {
    const run = vi.fn()
    const where = vi.fn(() => ({ run }))
    const deleteFrom = vi.fn(() => ({ where }))
    const database = { delete: deleteFrom } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    repository.remove(1)

    expect(deleteFrom).toHaveBeenCalledWith(playlists)
    expect(run).toHaveBeenCalledOnce()
  })

  it('computes the next position from MAX(position), not COUNT(*), so it does not collide after a removal', () => {
    const selectAll = vi.fn(() => [{ maxPosition: 5 }])
    const selectWhere = vi.fn(() => ({ all: selectAll }))
    const selectFrom = vi.fn(() => ({ where: selectWhere }))
    const select = vi.fn(() => ({ from: selectFrom }))
    const insertRun = vi.fn()
    const insertValues = vi.fn(() => ({ run: insertRun }))
    const insert = vi.fn(() => ({ values: insertValues }))
    const database = { select, insert } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    repository.addTrack(1, 42)

    expect(insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ playlistId: 1, trackId: 42, position: 6 }),
    )
  })

  it('starts at position 0 for the first track added to a playlist', () => {
    const selectAll = vi.fn(() => [{ maxPosition: null }])
    const selectWhere = vi.fn(() => ({ all: selectAll }))
    const selectFrom = vi.fn(() => ({ where: selectWhere }))
    const select = vi.fn(() => ({ from: selectFrom }))
    const insertRun = vi.fn()
    const insertValues = vi.fn(() => ({ run: insertRun }))
    const insert = vi.fn(() => ({ values: insertValues }))
    const database = { select, insert } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    repository.addTrack(1, 42)

    expect(insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ position: 0 }),
    )
  })

  it('removes a track from a playlist', () => {
    const run = vi.fn()
    const where = vi.fn(() => ({ run }))
    const deleteFrom = vi.fn(() => ({ where }))
    const database = { delete: deleteFrom } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    repository.removeTrack(1, 42)

    expect(deleteFrom).toHaveBeenCalledWith(playlistTracks)
  })

  it('reorders tracks atomically inside a transaction', () => {
    const run = vi.fn()
    const where = vi.fn(() => ({ run }))
    const set = vi.fn(() => ({ where }))
    const update = vi.fn(() => ({ set }))
    const txMock = { update }
    const transaction = vi.fn((callback: (tx: typeof txMock) => void) =>
      callback(txMock),
    )
    const database = { transaction } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    repository.reorderTracks(1, [10, 20, 30])

    expect(update).toHaveBeenCalledTimes(3)
    expect(set).toHaveBeenNthCalledWith(1, { position: 0 })
    expect(set).toHaveBeenNthCalledWith(2, { position: 1 })
    expect(set).toHaveBeenNthCalledWith(3, { position: 2 })
  })

  it('gets the tracks of a playlist ordered by position', () => {
    const row = {
      id: 1,
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      genre: null,
      coverMimeType: null,
      duration: 1000,
      format: 'MPEG',
      fileSize: 10,
      modifiedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    }
    const all = vi.fn(() => [row])
    const orderBy = vi.fn(() => ({ all }))
    const where = vi.fn(() => ({ orderBy }))
    const innerJoin = vi.fn(() => ({ where }))
    const from = vi.fn(() => ({ innerJoin }))
    const select = vi.fn(() => ({ from }))
    const database = { select } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    expect(repository.getTracks(1)).toEqual([{ ...row, coverUrl: null }])
    expect(from).toHaveBeenCalledWith(playlistTracks)
    expect(innerJoin).toHaveBeenCalledWith(tracks, expect.anything())
    expect(select).not.toHaveBeenCalledWith(
      expect.objectContaining({ coverData: expect.anything() }),
    )
  })

  it('builds an on-demand pastel-cover:// URL for playlist tracks that have a cover', () => {
    const row = {
      id: 7,
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      genre: null,
      coverMimeType: 'image/jpeg',
      duration: 1000,
      format: 'MPEG',
      fileSize: 10,
      modifiedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    }
    const all = vi.fn(() => [row])
    const orderBy = vi.fn(() => ({ all }))
    const where = vi.fn(() => ({ orderBy }))
    const innerJoin = vi.fn(() => ({ where }))
    const from = vi.fn(() => ({ innerJoin }))
    const select = vi.fn(() => ({ from }))
    const database = { select } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    expect(repository.getTracks(1)).toEqual([
      { ...row, coverUrl: 'pastel-cover://track/7' },
    ])
  })

  it('deletes all playlists (junction rows are cleaned up by the FK cascade)', () => {
    const run = vi.fn(() => ({ changes: 3 }))
    const deleteFrom = vi.fn(() => ({ run }))
    const database = { delete: deleteFrom } as unknown as AppDatabase
    const repository = createPlaylistRepository(database)

    expect(repository.deleteAll()).toBe(3)
    expect(deleteFrom).toHaveBeenCalledWith(playlists)
  })
})
