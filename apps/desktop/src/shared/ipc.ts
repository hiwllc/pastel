import type {
  LibraryGenre,
  LibraryListParams,
  LibraryListResult,
  LibraryRecommendParams,
  LibraryResetResult,
  LibraryScanProgress,
  LibraryScanResult,
  LibraryToggleLikedResult,
  LibraryTrack,
} from './library'
import type { PlayerTrayCommand, TrayPlayerState } from './player'
import type { PlaylistWithCount } from './playlist'

export const IPC_CHANNELS = {
  ping: 'ping',
  libraryList: 'library:list',
  libraryGetTrack: 'library:getTrack',
  libraryReset: 'library:reset',
  libraryScan: 'library:scan',
  libraryScanProgress: 'library:scan-progress',
  libraryDeleteTrack: 'library:deleteTrack',
  libraryToggleLiked: 'library:toggleLiked',
  libraryRecordPlay: 'library:recordPlay',
  libraryListRecentlyPlayed: 'library:listRecentlyPlayed',
  libraryListGenres: 'library:listGenres',
  libraryRecommendNext: 'library:recommendNext',
  playlistList: 'playlist:list',
  playlistCreate: 'playlist:create',
  playlistRename: 'playlist:rename',
  playlistDelete: 'playlist:delete',
  playlistAddTrack: 'playlist:addTrack',
  playlistRemoveTrack: 'playlist:removeTrack',
  playlistReorderTracks: 'playlist:reorderTracks',
  playlistTracks: 'playlist:tracks',
  playerStateChanged: 'player:stateChanged',
  playerCommand: 'player:command',
  systemGetUserName: 'system:getUserName',
} as const

export type AppApi = {
  ping: () => Promise<'pong'>
  library: {
    list: (params: LibraryListParams) => Promise<LibraryListResult>
    getTrack: (id: number) => Promise<LibraryTrack | null>
    reset: () => Promise<LibraryResetResult>
    scan: () => Promise<LibraryScanResult>
    onScanProgress: (
      callback: (progress: LibraryScanProgress) => void,
    ) => () => void
    deleteTrack: (id: number) => Promise<{ deleted: boolean }>
    toggleLiked: (id: number) => Promise<LibraryToggleLikedResult>
    recordPlay: (id: number) => Promise<void>
    listRecentlyPlayed: (limit: number) => Promise<Array<LibraryTrack>>
    listGenres: () => Promise<Array<LibraryGenre>>
    recommendNext: (
      params: LibraryRecommendParams,
    ) => Promise<LibraryTrack | null>
  }
  playlist: {
    list: () => Promise<Array<PlaylistWithCount>>
    create: (name: string) => Promise<PlaylistWithCount>
    rename: (id: number, name: string) => Promise<void>
    delete: (id: number) => Promise<void>
    addTrack: (playlistId: number, trackId: number) => Promise<void>
    removeTrack: (playlistId: number, trackId: number) => Promise<void>
    reorderTracks: (
      playlistId: number,
      orderedTrackIds: Array<number>,
    ) => Promise<void>
    tracks: (playlistId: number) => Promise<Array<LibraryTrack>>
  }
  player: {
    notifyStateChanged: (state: TrayPlayerState) => void
    onCommand: (callback: (command: PlayerTrayCommand) => void) => () => void
  }
  system: {
    getUserName: () => Promise<string>
  }
}
