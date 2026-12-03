import { describe, expect, it, vi } from 'vitest'
import { createIpcHandlers } from './ipc-handlers'
import type { LibraryRepository } from './library-repository'
import type { PlaylistRepository } from './playlist-repository'

function createRepository(): LibraryRepository {
  return {
    list: vi.fn(() => ({ tracks: [], total: 0 })),
    findById: vi.fn(() => undefined),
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
    deleteAll: vi.fn(() => 0),
  }
}

describe('IPC handlers', () => {
  it('responds to ping with pong', () => {
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
    })

    expect(handlers.ping()).toBe('pong')
  })

  it('returns the OS user name', () => {
    const getUserName = vi.fn(() => 'wallace')
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      getUserName,
      scanLibrary: vi.fn(),
    })

    expect(handlers.getUserName()).toBe('wallace')
    expect(getUserName).toHaveBeenCalledOnce()
  })

  it('returns a page of the persisted library', () => {
    const repository = createRepository()
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
    })

    expect(handlers.listLibrary({ limit: 50, offset: 0 })).toEqual({
      tracks: [],
      total: 0,
    })
    expect(repository.list).toHaveBeenCalledWith({ limit: 50, offset: 0 })
  })

  it('gets a single track by id', () => {
    const repository = createRepository()
    const track = {
      id: 7,
      path: '/music/track.mp3',
      title: 'Track',
      artist: 'Artist',
      album: null,
      genre: null,
      likedAt: null,
      lastPlayedAt: null,
      coverUrl: null,
      coverMimeType: null,
      duration: 120000,
      format: 'MPEG',
      fileSize: 1024,
      modifiedAt: 1,
      createdAt: 1,
      updatedAt: 1,
    }
    vi.mocked(repository.findTrackById).mockReturnValue(track)
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
    })

    expect(handlers.getTrack(7)).toEqual(track)
    expect(repository.findTrackById).toHaveBeenCalledWith(7)
  })

  it('returns null when getting a track that does not exist', () => {
    const repository = createRepository()
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
    })

    expect(handlers.getTrack(999)).toBeNull()
  })

  it('removes all persisted tracks and playlists when resetting the library', async () => {
    const repository = createRepository()
    const playlistRepository = createPlaylistRepositoryFake()
    vi.mocked(repository.deleteAll).mockReturnValue(12)
    const handlers = createIpcHandlers({
      repository,
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(async () => ({
        confirmed: true,
        removeFromCloud: false,
      })),
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
    })

    await expect(handlers.resetLibrary()).resolves.toEqual({
      confirmed: true,
      deleted: 12,
    })

    expect(repository.deleteAll).toHaveBeenCalledOnce()
    expect(playlistRepository.deleteAll).toHaveBeenCalledOnce()
  })

  it('keeps persisted tracks and playlists when reset is cancelled', async () => {
    const repository = createRepository()
    const playlistRepository = createPlaylistRepositoryFake()
    const handlers = createIpcHandlers({
      repository,
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(async () => ({
        confirmed: false,
        removeFromCloud: false,
      })),
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
    })

    await expect(handlers.resetLibrary()).resolves.toEqual({
      confirmed: false,
      deleted: 0,
    })
    expect(repository.deleteAll).not.toHaveBeenCalled()
    expect(playlistRepository.deleteAll).not.toHaveBeenCalled()
  })

  it('does not scan when directory selection is cancelled', async () => {
    const scanLibrary = vi.fn()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(async () => null),
      confirmLibraryReset: vi.fn(),
      getUserName: vi.fn(() => 'wallace'),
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
      failedPaths: [],
      cancelled: false,
    }
    const scanLibrary = vi.fn(async () => scanResult)
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(async () => '/music'),
      confirmLibraryReset: vi.fn(),
      getUserName: vi.fn(() => 'wallace'),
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
      failedPaths: [],
      cancelled: false,
    }))
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(async () => '/music'),
      confirmLibraryReset: vi.fn(),
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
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
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
    })

    handlers.getPlaylistTracks(1)

    expect(playlistRepository.getTracks).toHaveBeenCalledWith(1)
  })

  it('recommends a track of the same genre, skipping already-played ones', () => {
    const repository = createRepository()
    const recommended = { id: 4, title: 'Next' }
    vi.mocked(repository.listRecommendationCandidates).mockReturnValue([
      { id: 1, artist: 'A', genre: 'Trance', lastPlayedAt: null },
      { id: 2, artist: 'B', genre: 'Trance', lastPlayedAt: null },
      { id: 3, artist: 'C', genre: 'Bass House', lastPlayedAt: null },
      { id: 4, artist: 'D', genre: 'Trance', lastPlayedAt: null },
    ])
    vi.mocked(repository.findTrackById).mockReturnValue(
      recommended as unknown as ReturnType<LibraryRepository['findTrackById']>,
    )
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
      random: () => 0,
      now: () => 1,
    })

    expect(
      handlers.recommendNext({ seedTrackIds: [1], excludeTrackIds: [2] }),
    ).toBe(recommended)
    expect(repository.findTrackById).toHaveBeenCalledWith(4)
  })

  it('returns null when there is nothing left to recommend', () => {
    const handlers = createIpcHandlers({
      repository: createRepository(),
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
    })

    expect(
      handlers.recommendNext({ seedTrackIds: [], excludeTrackIds: [] }),
    ).toBeNull()
  })
})

describe('IPC handlers: ganchos da nuvem', () => {
  function setupWithCloud() {
    const calls: Array<string> = []
    const repository = createRepository()
    const playlistRepository = createPlaylistRepositoryFake()
    vi.mocked(playlistRepository.remove).mockImplementation(() => {
      calls.push('remove')
    })
    vi.mocked(repository.deleteAll).mockImplementation(() => {
      calls.push('deleteAll')
      return 3
    })
    vi.mocked(repository.deleteById).mockImplementation(() => {
      calls.push('deleteById')
      return 1
    })
    const playlistSnapshot = { cloudId: 'uuid-1', trackIds: [1] }
    const trackSnapshot = {
      trackId: 5,
      contentHash: 'h',
      wasInCloud: true,
      playlistIds: [],
    }
    const cloudHooks = {
      onTrackAddedToPlaylist: vi.fn(),
      onTrackRemovedFromPlaylist: vi.fn(async () => {}),
      onPlaylistChanged: vi.fn(),
      snapshotPlaylist: vi.fn(() => {
        calls.push('snapshotPlaylist')
        return playlistSnapshot
      }),
      onPlaylistDeleted: vi.fn(async () => {}),
      snapshotTrack: vi.fn(() => {
        calls.push('snapshotTrack')
        return trackSnapshot
      }),
      onTrackDeleted: vi.fn(),
      resetLibrary: vi.fn(() => {
        calls.push('cloudReset')
      }),
    }
    const handlers = createIpcHandlers({
      repository,
      playlistRepository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(async () => ({
        confirmed: true,
        removeFromCloud: true,
      })),
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
      cloudHooks,
    })
    return { handlers, cloudHooks, calls, playlistSnapshot, trackSnapshot }
  }

  it('notifica a nuvem depois de mexer nas faixas e na ordem de uma playlist', () => {
    const { handlers, cloudHooks } = setupWithCloud()

    handlers.addTrackToPlaylist(7, 2)
    handlers.removeTrackFromPlaylist(7, 3)
    handlers.reorderPlaylistTracks(7, [3, 2])
    handlers.renamePlaylist(7, 'Nova')

    expect(cloudHooks.onTrackAddedToPlaylist).toHaveBeenCalledWith(7, 2)
    expect(cloudHooks.onTrackRemovedFromPlaylist).toHaveBeenCalledWith(7, 3)
    expect(cloudHooks.onPlaylistChanged).toHaveBeenCalledTimes(2)
  })

  it('tira o snapshot ANTES de apagar a playlist (o cascade leva as faixas)', () => {
    const { handlers, cloudHooks, calls, playlistSnapshot } = setupWithCloud()

    handlers.deletePlaylist(7)

    expect(calls).toEqual(['snapshotPlaylist', 'remove'])
    expect(cloudHooks.onPlaylistDeleted).toHaveBeenCalledWith(
      7,
      playlistSnapshot,
    )
  })

  it('tira o snapshot ANTES de apagar a faixa da biblioteca', () => {
    const { handlers, cloudHooks, calls, trackSnapshot } = setupWithCloud()

    expect(handlers.deleteTrack(5)).toEqual({ deleted: true })

    expect(calls).toEqual(['snapshotTrack', 'deleteById'])
    expect(cloudHooks.onTrackDeleted).toHaveBeenCalledWith(trackSnapshot)
  })

  it('avisa a nuvem do reset ANTES de apagar a biblioteca, com a escolha da caixinha', async () => {
    const { handlers, cloudHooks, calls } = setupWithCloud()

    await handlers.resetLibrary()

    expect(calls).toEqual(['cloudReset', 'deleteAll'])
    expect(cloudHooks.resetLibrary).toHaveBeenCalledWith({
      removeFromCloud: true,
    })
  })

  it('keeps the folders used by the automatic rescan up to date', async () => {
    const repository = createRepository()
    vi.mocked(repository.findById).mockReturnValue({ path: '/music/a.mp3' })
    vi.mocked(repository.deleteById).mockReturnValue(1)
    const libraryFolders = {
      add: vi.fn(),
      excludePath: vi.fn(),
      deleteAll: vi.fn(),
    }
    const libraryRescan = { cancel: vi.fn() }
    const handlers = createIpcHandlers({
      repository,
      playlistRepository: createPlaylistRepositoryFake(),
      chooseLibraryDirectory: vi.fn(async () => '/music'),
      confirmLibraryReset: vi.fn(async () => ({
        confirmed: true,
        removeFromCloud: false,
      })),
      getUserName: vi.fn(() => 'wallace'),
      scanLibrary: vi.fn(),
      libraryFolders,
      libraryRescan,
    })

    await handlers.scanLibrary()
    expect(libraryFolders.add).toHaveBeenCalledWith('/music')

    handlers.deleteTrack(7)
    expect(libraryFolders.excludePath).toHaveBeenCalledWith('/music/a.mp3')

    await handlers.resetLibrary()
    expect(libraryRescan.cancel).toHaveBeenCalledOnce()
    expect(libraryFolders.deleteAll).toHaveBeenCalledOnce()
  })
})
