import { contextBridge, ipcRenderer } from 'electron'
import type { AppApi } from '../shared/ipc'

const api: AppApi = {
  ping: () => ipcRenderer.invoke('ping'),
}

contextBridge.exposeInMainWorld('api', api)
