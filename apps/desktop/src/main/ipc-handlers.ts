import type {
  LibraryListParams,
  LibraryRecommendParams,
  LibraryResetResult,
  LibraryScanProgress,
  LibraryScanResult,
  LibraryTrack,
} from '../shared/library'
import type { CloudSyncService } from './cloud/sync-service'
import type { LibraryFolderRepository } from './library-folder-repository'
import type { LibraryRepository } from './library-repository'
import type { LibraryRescan } from './library-rescan'
import type { PlaylistRepository } from './playlist-repository'
import { pickRecommendation } from './recommendation'

// Ganchos da sincronização com a nuvem: playlists sincronizadas acompanham as
// mudanças feitas aqui. Opcional pra testar os handlers sem a nuvem
type CloudHooks = Pick<
  CloudSyncService,
  | 'onTrackAddedToPlaylist'
  | 'onTrackRemovedFromPlaylist'
  | 'onPlaylistChanged'
  | 'snapshotPlaylist'
  | 'onPlaylistDeleted'
  | 'snapshotTrack'
  | 'onTrackDeleted'
  | 'resetLibrary'
>

export type LibraryResetConfirmation = {
  confirmed: boolean
  // Caixinha do diálogo (só aparece conectado à nuvem)
  removeFromCloud: boolean
}

type IpcHandlerDependencies = {
  // Curtiu ou tocou: hora de mandar pra nuvem
  onActivity?: () => void
  cloudHooks?: CloudHooks
  // Pastas que o rescan automático relê. Opcionais pelo mesmo motivo
  libraryFolders?: Pick<
    LibraryFolderRepository,
    'add' | 'excludePath' | 'deleteAll'
  >
  libraryRescan?: Pick<LibraryRescan, 'cancel'>
  repository: LibraryRepository
  playlistRepository: PlaylistRepository
  chooseLibraryDirectory: () => Promise<string | null>
  confirmLibraryReset: () => Promise<LibraryResetConfirmation>
  getUserName: () => string
  random?: () => number
  now?: () => number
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
  getUserName,
  scanLibrary,
  cloudHooks,
  libraryFolders,
  libraryRescan,
  onActivity,
  random = Math.random,
  now = Date.now,
}: IpcHandlerDependencies) {
  return {
    ping: (): 'pong' => 'pong',
    getUserName: (): string => getUserName(),
    listLibrary: (params: LibraryListParams) => repository.list(params),
    getTrack: (id: number): LibraryTrack | null =>
      repository.findTrackById(id) ?? null,
    resetLibrary: async (): Promise<LibraryResetResult> => {
      const { confirmed, removeFromCloud } = await confirmLibraryReset()

      if (!confirmed) {
        return { confirmed: false, deleted: 0 }
      }

      // Um rescan em andamento gravaria faixas de novo depois do reset
      libraryRescan?.cancel()
      // Antes de apagar: a nuvem precisa ler os hashes e as playlists
      cloudHooks?.resetLibrary({ removeFromCloud })
      const deleted = repository.deleteAll()
      playlistRepository.deleteAll()
      libraryFolders?.deleteAll()

      return {
        confirmed: true,
        deleted,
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
          failedPaths: [],
          cancelled: true,
        }
      }

      // Antes do scan: se o app fechar no meio, o próximo rescan termina
      libraryFolders?.add(directory)

      return scanLibrary(directory, onProgress)
    },
    deleteTrack: (id: number): { deleted: boolean } => {
      // Antes de apagar: o cascade leva junto o que a limpeza da nuvem lê
      const snapshot = cloudHooks?.snapshotTrack(id)
      const path = repository.findById(id)?.path
      const deleted = repository.deleteById(id) > 0

      if (deleted && path) {
        libraryFolders?.excludePath(path)
      }

      if (deleted && snapshot) {
        cloudHooks?.onTrackDeleted(snapshot)
      }

      return { deleted }
    },
    toggleLiked: (id: number) => {
      const result = repository.toggleLiked(id)
      onActivity?.()
      return result
    },
    recordPlay: (id: number) => {
      repository.recordPlay(id)
      onActivity?.()
    },
    listRecentlyPlayed: (limit: number) => repository.listRecentlyPlayed(limit),
    listGenres: () => repository.listGenres(),
    recommendNext: ({
      seedTrackIds,
      excludeTrackIds,
    }: LibraryRecommendParams): LibraryTrack | null => {
      const id = pickRecommendation({
        candidates: repository.listRecommendationCandidates(),
        seedTrackIds,
        excludeTrackIds,
        now: now(),
        random,
      })

      return id === null ? null : (repository.findTrackById(id) ?? null)
    },
    listPlaylists: () => playlistRepository.list(),
    createPlaylist: (name: string) => playlistRepository.create(name),
    renamePlaylist: (id: number, name: string) => {
      playlistRepository.rename(id, name)
      cloudHooks?.onPlaylistChanged(id)
    },
    deletePlaylist: (id: number) => {
      const snapshot = cloudHooks?.snapshotPlaylist(id) ?? null
      playlistRepository.remove(id)

      if (snapshot) {
        void cloudHooks?.onPlaylistDeleted(id, snapshot)
      }
    },
    addTrackToPlaylist: (playlistId: number, trackId: number) => {
      playlistRepository.addTrack(playlistId, trackId)
      cloudHooks?.onTrackAddedToPlaylist(playlistId, trackId)
    },
    removeTrackFromPlaylist: (playlistId: number, trackId: number) => {
      playlistRepository.removeTrack(playlistId, trackId)
      void cloudHooks?.onTrackRemovedFromPlaylist(playlistId, trackId)
    },
    reorderPlaylistTracks: (
      playlistId: number,
      orderedTrackIds: Array<number>,
    ) => {
      playlistRepository.reorderTracks(playlistId, orderedTrackIds)
      cloudHooks?.onPlaylistChanged(playlistId)
    },
    getPlaylistTracks: (playlistId: number) =>
      playlistRepository.getTracks(playlistId),
  }
}
