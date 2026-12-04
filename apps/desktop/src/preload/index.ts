import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron'
import type { CloudPlaylistStatus, CloudTrackStatus } from '../shared/cloud'
import { type AppApi, IPC_CHANNELS } from '../shared/ipc'
import type {
  LibraryActivityChange,
  LibraryScanProgress,
} from '../shared/library'
import type { PlayerTrayCommand } from '../shared/player'
import type { AvailableUpdate } from '../shared/update'

const api: AppApi = {
  ping: () => ipcRenderer.invoke(IPC_CHANNELS.ping),
  library: {
    list: (params) => ipcRenderer.invoke(IPC_CHANNELS.libraryList, params),
    getTrack: (id) => ipcRenderer.invoke(IPC_CHANNELS.libraryGetTrack, id),
    reset: () => ipcRenderer.invoke(IPC_CHANNELS.libraryReset),
    scan: () => ipcRenderer.invoke(IPC_CHANNELS.libraryScan),
    onScanProgress: (callback) => {
      const listener = (
        _event: IpcRendererEvent,
        progress: LibraryScanProgress,
      ) => callback(progress)

      ipcRenderer.on(IPC_CHANNELS.libraryScanProgress, listener)

      return () =>
        ipcRenderer.removeListener(IPC_CHANNELS.libraryScanProgress, listener)
    },
    onRescanned: (callback) => {
      const listener = (_event: IpcRendererEvent, indexed: number) =>
        callback(indexed)

      ipcRenderer.on(IPC_CHANNELS.libraryRescanned, listener)

      return () =>
        ipcRenderer.removeListener(IPC_CHANNELS.libraryRescanned, listener)
    },
    deleteTrack: (id) =>
      ipcRenderer.invoke(IPC_CHANNELS.libraryDeleteTrack, id),
    toggleLiked: (id) =>
      ipcRenderer.invoke(IPC_CHANNELS.libraryToggleLiked, id),
    recordPlay: (id) => ipcRenderer.invoke(IPC_CHANNELS.libraryRecordPlay, id),
    onActivityChanged: (callback) => {
      const listener = (
        _event: IpcRendererEvent,
        change: LibraryActivityChange,
      ) => callback(change)

      ipcRenderer.on(IPC_CHANNELS.libraryActivityChanged, listener)

      return () =>
        ipcRenderer.removeListener(
          IPC_CHANNELS.libraryActivityChanged,
          listener,
        )
    },
    listRecentlyPlayed: (limit) =>
      ipcRenderer.invoke(IPC_CHANNELS.libraryListRecentlyPlayed, limit),
    listGenres: () => ipcRenderer.invoke(IPC_CHANNELS.libraryListGenres),
    recommendNext: (params) =>
      ipcRenderer.invoke(IPC_CHANNELS.libraryRecommendNext, params),
  },
  playlist: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.playlistList),
    create: (name) => ipcRenderer.invoke(IPC_CHANNELS.playlistCreate, name),
    rename: (id, name) =>
      ipcRenderer.invoke(IPC_CHANNELS.playlistRename, id, name),
    delete: (id) => ipcRenderer.invoke(IPC_CHANNELS.playlistDelete, id),
    addTrack: (playlistId, trackId) =>
      ipcRenderer.invoke(IPC_CHANNELS.playlistAddTrack, playlistId, trackId),
    removeTrack: (playlistId, trackId) =>
      ipcRenderer.invoke(IPC_CHANNELS.playlistRemoveTrack, playlistId, trackId),
    reorderTracks: (playlistId, orderedTrackIds) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.playlistReorderTracks,
        playlistId,
        orderedTrackIds,
      ),
    tracks: (playlistId) =>
      ipcRenderer.invoke(IPC_CHANNELS.playlistTracks, playlistId),
  },
  player: {
    notifyStateChanged: (state) =>
      ipcRenderer.send(IPC_CHANNELS.playerStateChanged, state),
    onCommand: (callback) => {
      const listener = (_event: IpcRendererEvent, command: PlayerTrayCommand) =>
        callback(command)

      ipcRenderer.on(IPC_CHANNELS.playerCommand, listener)

      return () =>
        ipcRenderer.removeListener(IPC_CHANNELS.playerCommand, listener)
    },
  },
  system: {
    getUserName: () => ipcRenderer.invoke(IPC_CHANNELS.systemGetUserName),
  },
  update: {
    getAvailable: () => ipcRenderer.invoke(IPC_CHANNELS.updateGetAvailable),
    dismiss: () => ipcRenderer.invoke(IPC_CHANNELS.updateDismiss),
    onChanged: (callback) => {
      const listener = (
        _event: IpcRendererEvent,
        update: AvailableUpdate | null,
      ) => callback(update)

      ipcRenderer.on(IPC_CHANNELS.updateChanged, listener)

      return () =>
        ipcRenderer.removeListener(IPC_CHANNELS.updateChanged, listener)
    },
  },
  cloud: {
    getConnection: () => ipcRenderer.invoke(IPC_CHANNELS.cloudGetConnection),
    connect: (params) => ipcRenderer.invoke(IPC_CHANNELS.cloudConnect, params),
    disconnect: () => ipcRenderer.invoke(IPC_CHANNELS.cloudDisconnect),
    createPairingCode: () =>
      ipcRenderer.invoke(IPC_CHANNELS.cloudCreatePairingCode),
    listDevices: () => ipcRenderer.invoke(IPC_CHANNELS.cloudListDevices),
    revokeDevice: (deviceId) =>
      ipcRenderer.invoke(IPC_CHANNELS.cloudRevokeDevice, deviceId),
    listStatuses: () => ipcRenderer.invoke(IPC_CHANNELS.cloudListStatuses),
    enqueueTrack: (trackId) =>
      ipcRenderer.invoke(IPC_CHANNELS.cloudEnqueueTrack, trackId),
    removeTrack: (trackId) =>
      ipcRenderer.invoke(IPC_CHANNELS.cloudRemoveTrack, trackId),
    onStatusChanged: (callback) => {
      // Desembrulha o IpcRendererEvent (não clonável pelo contextBridge)
      const listener = (_event: IpcRendererEvent, status: CloudTrackStatus) =>
        callback(status)

      ipcRenderer.on(IPC_CHANNELS.cloudStatusChanged, listener)

      return () =>
        ipcRenderer.removeListener(IPC_CHANNELS.cloudStatusChanged, listener)
    },
    listPlaylistStatuses: () =>
      ipcRenderer.invoke(IPC_CHANNELS.cloudListPlaylistStatuses),
    syncPlaylist: (playlistId) =>
      ipcRenderer.invoke(IPC_CHANNELS.cloudSyncPlaylist, playlistId),
    unsyncPlaylist: (playlistId) =>
      ipcRenderer.invoke(IPC_CHANNELS.cloudUnsyncPlaylist, playlistId),
    onPlaylistStatusChanged: (callback) => {
      const listener = (
        _event: IpcRendererEvent,
        status: CloudPlaylistStatus,
      ) => callback(status)

      ipcRenderer.on(IPC_CHANNELS.cloudPlaylistStatusChanged, listener)

      return () =>
        ipcRenderer.removeListener(
          IPC_CHANNELS.cloudPlaylistStatusChanged,
          listener,
        )
    },
  },
}

contextBridge.exposeInMainWorld('api', api)
