import { describe, expect, it, vi } from 'vitest'
import { createIpcHandlers } from './ipc-handlers'
import type { LibraryRepository } from './library-repository'
import type { PlaylistRepository } from './playlist-repository'

function createRepository(): LibraryRepository {
  return {
    list: vi.fn(() => ({ tracks: [], total: 0 })),
    findById: vi.fn(() => undefined),
    upsert: vi.fn(),
    deleteById: vi.fn(() => 0),
    toggleLiked: vi.fn(() => ({ likedAt: null })),
    recordPlay: vi.fn(),
    listRecentlyPlayed: vi.fn(() => []),
    deleteAll: vi.fn(() => 0),
  }
}

function createPlaylistRepositoryFake(): PlaylistRepository {
  return {
    list: vi.fn(() => []),
    create: vi.fn((name: string) => ({
      id: 1,
      name,
      trackCount: 0,
      createdAt: 1,
      updatedAt: 1,
    })),
    rename: vi.fn(),
    remove: vi.fn(),
    addTrack: vi.fn(),
    removeTrack: vi.fn(),
    reorderTracks: vi.fn(),
    getTracks: vi.fn(() => []),
  }
}

describe('IPC handlers', () => {
  it('responds to ping with pong', () => {
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    expect(handlers.ping()).toBe('pong')
  })

  it('returns a page of the persisted library', () => {
    const repository = createRepository()
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    expect(handlers.listLibrary({ limit: 50, offset: 0 })).toEqual({
      tracks: [],
      total: 0,
    })
    expect(repository.list).toHaveBeenCalledWith({ limit: 50, offset: 0 })
  })

  it('removes all persisted tracks when resetting the library', async () => {
    const repository = createRepository()
    vi.mocked(repository.deleteAll).mockReturnValue(12)
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(async () => true),
      scanLibrary: vi.fn(),
    })

    await expect(handlers.resetLibrary()).resolves.toEqual({
      confirmed: true,
      deleted: 12,
    })

    expect(repository.deleteAll).toHaveBeenCalledOnce()
  })

  it('keeps persisted tracks when reset is cancelled', async () => {
    const repository = createRepository()
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(async () => false),
      scanLibrary: vi.fn(),
    })

    await expect(handlers.resetLibrary()).resolves.toEqual({
      confirmed: false,
      deleted: 0,
    })
    expect(repository.deleteAll).not.toHaveBeenCalled()
  })

  it('does not scan when directory selection is cancelled', async () => {
    const scanLibrary = vi.fn()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(async () => null),
      confirmLibraryReset: vi.fn(),
      scanLibrary,
    })

    await expect(handlers.scanLibrary()).resolves.toMatchObject({
      cancelled: true,
      directory: null,
    })
    expect(scanLibrary).not.toHaveBeenCalled()
  })

  it('scans the selected directory', async () => {
    const scanResult = {
      directory: '/music',
      discovered: 2,
      indexed: 2,
      failed: 0,
      cancelled: false,
    }
    const scanLibrary = vi.fn(async () => scanResult)
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(async () => '/music'),
      confirmLibraryReset: vi.fn(),
      scanLibrary,
    })

    await expect(handlers.scanLibrary()).resolves.toEqual(scanResult)
    expect(scanLibrary).toHaveBeenCalledWith('/music', undefined)
  })

  it('forwards an onProgress callback to the injected scanner', async () => {
    const scanLibrary = vi.fn(async () => ({
      directory: '/music',
      discovered: 0,
      indexed: 0,
      failed: 0,
      cancelled: false,
    }))
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(async () => '/music'),
      confirmLibraryReset: vi.fn(),
      scanLibrary,
    })
    const onProgress = vi.fn()

    await handlers.scanLibrary(onProgress)

    expect(scanLibrary).toHaveBeenCalledWith('/music', onProgress)
  })

  it('deletes a track by id', () => {
    const repository = createRepository()
    vi.mocked(repository.deleteById).mockReturnValue(1)
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    expect(handlers.deleteTrack(7)).toEqual({ deleted: true })
    expect(repository.deleteById).toHaveBeenCalledWith(7)
  })

  it('reports deleted: false when the track no longer exists', () => {
    const repository = createRepository()
    vi.mocked(repository.deleteById).mockReturnValue(0)
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    expect(handlers.deleteTrack(7)).toEqual({ deleted: false })
  })

  it('toggles a track as liked', () => {
    const repository = createRepository()
    vi.mocked(repository.toggleLiked).mockReturnValue({ likedAt: 12345 })
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    expect(handlers.toggleLiked(7)).toEqual({ likedAt: 12345 })
    expect(repository.toggleLiked).toHaveBeenCalledWith(7)
  })

  it('lists playlists', () => {
    const playlistRepository = createPlaylistRepositoryFake()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    handlers.listPlaylists()

    expect(playlistRepository.list).toHaveBeenCalledOnce()
  })

  it('creates a playlist', () => {
    const playlistRepository = createPlaylistRepositoryFake()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    expect(handlers.createPlaylist('Trance')).toMatchObject({
      name: 'Trance',
    })
    expect(playlistRepository.create).toHaveBeenCalledWith('Trance')
  })

  it('renames a playlist', () => {
    const playlistRepository = createPlaylistRepositoryFake()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    handlers.renamePlaylist(1, 'New name')

    expect(playlistRepository.rename).toHaveBeenCalledWith(1, 'New name')
  })

  it('deletes a playlist', () => {
    const playlistRepository = createPlaylistRepositoryFake()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    handlers.deletePlaylist(1)

    expect(playlistRepository.remove).toHaveBeenCalledWith(1)
  })

  it('adds a track to a playlist', () => {
    const playlistRepository = createPlaylistRepositoryFake()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    handlers.addTrackToPlaylist(1, 42)

    expect(playlistRepository.addTrack).toHaveBeenCalledWith(1, 42)
  })

  it('removes a track from a playlist', () => {
    const playlistRepository = createPlaylistRepositoryFake()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    handlers.removeTrackFromPlaylist(1, 42)

    expect(playlistRepository.removeTrack).toHaveBeenCalledWith(1, 42)
  })

  it('reorders playlist tracks', () => {
    const playlistRepository = createPlaylistRepositoryFake()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    handlers.reorderPlaylistTracks(1, [10, 20, 30])

    expect(playlistRepository.reorderTracks).toHaveBeenCalledWith(
      1,
      [10, 20, 30],
    )
  })

  it('gets the tracks of a playlist', () => {
    const playlistRepository = createPlaylistRepositoryFake()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    handlers.getPlaylistTracks(1)

    expect(playlistRepository.getTracks).toHaveBeenCalledWith(1)
  })
})
