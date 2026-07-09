import { join } from 'node:path'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import icon from '../../resources/icon.png?asset'
import { registerRoute } from '../shared/electron-router'
import { IPC_CHANNELS } from '../shared/ipc'
import type { LibraryListParams } from '../shared/library'
import { initializeDatabase } from './database'
import { createIpcHandlers } from './ipc-handlers'
import { createLibraryRepository } from './library-repository'
import { createLibraryScanner } from './library-scanner'

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  registerRoute({
    id: 'main',
    browserWindow: mainWindow,
    htmlFile: join(__dirname, '../renderer/index.html'),
    ...(process.env.ELECTRON_RENDERER_URL
      ? { devServerUrl: process.env.ELECTRON_RENDERER_URL }
      : {}),
  })
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.pastelplay')

  const database = initializeDatabase()
  const repository = createLibraryRepository(database)
  const scanLibrary = createLibraryScanner({ repository })
  const ipcHandlers = createIpcHandlers({
    repository,
    scanLibrary,
    confirmLibraryReset: async () => {
      const result = await dialog.showMessageBox({
        type: 'warning',
        title: 'Resetar aplicativo',
        message: 'Remover todas as músicas indexadas?',
        detail:
          'Os arquivos de áudio originais não serão apagados. Apenas os dados salvos no Pastel serão removidos.',
        buttons: ['Cancelar', 'Resetar aplicativo'],
        cancelId: 0,
        defaultId: 0,
        noLink: true,
      })

      return result.response === 1
    },
    chooseLibraryDirectory: async () => {
      const result = await dialog.showOpenDialog({
        title: 'Selecionar pasta de músicas',
        properties: ['openDirectory'],
      })

      return result.canceled ? null : (result.filePaths[0] ?? null)
    },
  })

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  ipcMain.handle(IPC_CHANNELS.ping, ipcHandlers.ping)
  ipcMain.handle(
    IPC_CHANNELS.libraryList,
    (_event, params: LibraryListParams) => ipcHandlers.listLibrary(params),
  )
  ipcMain.handle(IPC_CHANNELS.libraryReset, ipcHandlers.resetLibrary)
  ipcMain.handle(IPC_CHANNELS.libraryScan, ipcHandlers.scanLibrary)

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
