import type {
  LibraryListParams,
  LibraryResetResult,
  LibraryScanProgress,
  LibraryScanResult,
} from '../shared/library'
import type { LibraryRepository } from './library-repository'
import type { PlaylistRepository } from './playlist-repository'

type IpcHandlerDependencies = {
  repository: LibraryRepository
  playlistRepository: PlaylistRepository
  chooseLibraryDirectory: () => Promise<string | null>
  confirmLibraryReset: () => Promise<boolean>
  scanLibrary: (
    directory: string,
    onProgress?: (progress: LibraryScanProgress) => void,
  ) => Promise<LibraryScanResult>
}

export function createIpcHandlers({
  repository,
  playlistRepository,
  chooseLibraryDirectory,
  confirmLibraryReset,
  scanLibrary,
}: IpcHandlerDependencies) {
  return {
    ping: (): 'pong' => 'pong',
    listLibrary: (params: LibraryListParams) => repository.list(params),
    resetLibrary: async (): Promise<LibraryResetResult> => {
      const confirmed = await confirmLibraryReset()

      if (!confirmed) {
        return { confirmed: false, deleted: 0 }
      }

      return {
        confirmed: true,
        deleted: repository.deleteAll(),
      }
    },
    scanLibrary: async (
      onProgress?: (progress: LibraryScanProgress) => void,
    ): Promise<LibraryScanResult> => {
      const directory = await chooseLibraryDirectory()

      if (!directory) {
        return {
          directory: null,
          discovered: 0,
          indexed: 0,
          failed: 0,
          cancelled: true,
        }
      }

      return scanLibrary(directory, onProgress)
    },
    deleteTrack: (id: number): { deleted: boolean } => ({
      deleted: repository.deleteById(id) > 0,
    }),
    toggleLiked: (id: number) => repository.toggleLiked(id),
    recordPlay: (id: number) => repository.recordPlay(id),
    listRecentlyPlayed: (limit: number) => repository.listRecentlyPlayed(limit),
    listPlaylists: () => playlistRepository.list(),
    createPlaylist: (name: string) => playlistRepository.create(name),
    renamePlaylist: (id: number, name: string) =>
      playlistRepository.rename(id, name),
    deletePlaylist: (id: number) => playlistRepository.remove(id),
    addTrackToPlaylist: (playlistId: number, trackId: number) =>
      playlistRepository.addTrack(playlistId, trackId),
    removeTrackFromPlaylist: (playlistId: number, trackId: number) =>
      playlistRepository.removeTrack(playlistId, trackId),
    reorderPlaylistTracks: (
      playlistId: number,
      orderedTrackIds: Array<number>,
    ) => playlistRepository.reorderTracks(playlistId, orderedTrackIds),
    getPlaylistTracks: (playlistId: number) =>
      playlistRepository.getTracks(playlistId),
  }
}
