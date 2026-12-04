import type {
  CloudConnection,
  CloudConnectParams,
  CloudConnectResult,
  CloudDevice,
  CloudPairingCodeResult,
  CloudPlaylistStatus,
  CloudTrackStatus,
} from './cloud'
import type {
  LibraryActivityChange,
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
import type { AvailableUpdate } from './update'

export const IPC_CHANNELS = {
  ping: 'ping',
  libraryList: 'library:list',
  libraryGetTrack: 'library:getTrack',
  libraryReset: 'library:reset',
  libraryScan: 'library:scan',
  libraryScanProgress: 'library:scan-progress',
  libraryRescanned: 'library:rescanned',
  libraryDeleteTrack: 'library:deleteTrack',
  libraryToggleLiked: 'library:toggleLiked',
  libraryRecordPlay: 'library:recordPlay',
  libraryActivityChanged: 'library:activityChanged',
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
  updateGetAvailable: 'update:getAvailable',
  updateDismiss: 'update:dismiss',
  updateChanged: 'update:changed',
  cloudGetConnection: 'cloud:getConnection',
  cloudConnect: 'cloud:connect',
  cloudDisconnect: 'cloud:disconnect',
  cloudCreatePairingCode: 'cloud:createPairingCode',
  cloudListDevices: 'cloud:listDevices',
  cloudRevokeDevice: 'cloud:revokeDevice',
  cloudListStatuses: 'cloud:listStatuses',
  cloudEnqueueTrack: 'cloud:enqueueTrack',
  cloudRemoveTrack: 'cloud:removeTrack',
  cloudStatusChanged: 'cloud:statusChanged',
  cloudListPlaylistStatuses: 'cloud:listPlaylistStatuses',
  cloudSyncPlaylist: 'cloud:syncPlaylist',
  cloudUnsyncPlaylist: 'cloud:unsyncPlaylist',
  cloudPlaylistStatusChanged: 'cloud:playlistStatusChanged',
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
    // Push do main: o rescan automático indexou faixas novas ou alteradas
    onRescanned: (callback: (indexed: number) => void) => () => void
    deleteTrack: (id: number) => Promise<{ deleted: boolean }>
    toggleLiked: (id: number) => Promise<LibraryToggleLikedResult>
    recordPlay: (id: number) => Promise<void>
    onActivityChanged: (
      callback: (change: LibraryActivityChange) => void,
    ) => () => void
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
  update: {
    getAvailable: () => Promise<AvailableUpdate | null>
    dismiss: () => Promise<void>
    // Push do main: saiu versão nova, ou o aviso deixou de valer (null)
    onChanged: (
      callback: (update: AvailableUpdate | null) => void,
    ) => () => void
  }
  cloud: {
    getConnection: () => Promise<CloudConnection | null>
    connect: (params: CloudConnectParams) => Promise<CloudConnectResult>
    disconnect: () => Promise<void>
    createPairingCode: () => Promise<CloudPairingCodeResult>
    listDevices: () => Promise<Array<CloudDevice>>
    revokeDevice: (deviceId: string) => Promise<void>
    listStatuses: () => Promise<Array<CloudTrackStatus>>
    enqueueTrack: (trackId: number) => Promise<void>
    removeTrack: (trackId: number) => Promise<void>
    // Push do main a cada mudança de status de uma faixa (fila, envio, erro)
    onStatusChanged: (
      callback: (status: CloudTrackStatus) => void,
    ) => () => void
    listPlaylistStatuses: () => Promise<Array<CloudPlaylistStatus>>
    // Liga a sincronização: envia as faixas e acompanha as mudanças da playlist
    syncPlaylist: (playlistId: number) => Promise<void>
    unsyncPlaylist: (playlistId: number) => Promise<void>
    onPlaylistStatusChanged: (
      callback: (status: CloudPlaylistStatus) => void,
    ) => () => void
  }
}
