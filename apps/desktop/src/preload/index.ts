import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron'
import { type AppApi, IPC_CHANNELS } from '../shared/ipc'
import type { LibraryScanProgress } from '../shared/library'
import type { PlayerTrayCommand } from '../shared/player'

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
    deleteTrack: (id) =>
      ipcRenderer.invoke(IPC_CHANNELS.libraryDeleteTrack, id),
    toggleLiked: (id) =>
      ipcRenderer.invoke(IPC_CHANNELS.libraryToggleLiked, id),
    recordPlay: (id) => ipcRenderer.invoke(IPC_CHANNELS.libraryRecordPlay, id),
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
}

contextBridge.exposeInMainWorld('api', api)
