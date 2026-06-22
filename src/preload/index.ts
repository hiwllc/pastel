import { contextBridge, ipcRenderer } from 'electron'
import { type AppApi, IPC_CHANNELS } from '../shared/ipc'

const api: AppApi = {
  ping: () => ipcRenderer.invoke(IPC_CHANNELS.ping),
  library: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.libraryList),
    scan: () => ipcRenderer.invoke(IPC_CHANNELS.libraryScan),
  },
}

contextBridge.exposeInMainWorld('api', api)
