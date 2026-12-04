import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { join } from 'node:path'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  type MenuItemConstructorOptions,
  nativeImage,
  protocol,
  safeStorage,
  shell,
  Tray,
} from 'electron'
import ffmpegStatic from 'ffmpeg-static'
import icon from '../../resources/icon.png?asset'
import trayIconColor from '../../resources/trayIcon.png?asset'
import trayIconTemplate from '../../resources/trayIconTemplate.png?asset'
import type {
  CloudConnectParams,
  CloudPlaylistStatus,
  CloudTrackStatus,
} from '../shared/cloud'
import { COVER_PROTOCOL_SCHEME } from '../shared/cover'
import { registerRoute } from '../shared/electron-router'
import { IPC_CHANNELS } from '../shared/ipc'
import type {
  LibraryActivityChange,
  LibraryListParams,
  LibraryRecommendParams,
} from '../shared/library'
import {
  MEDIA_PROTOCOL_SCHEME,
  type PlayerTrayCommand,
  type TrayPlayerState,
} from '../shared/player'
import { createActivityRepository } from './cloud/activity-repository'
import { createActivitySync } from './cloud/activity-sync'
import { createCloudApiClient } from './cloud/api-client'
import { createCloudIpcHandlers } from './cloud/cloud-ipc'
import { createCloudRepository } from './cloud/cloud-repository'
import { createCloudConfigStore } from './cloud/config-store'
import { hashFile } from './cloud/hash'
import { createCloudSyncService } from './cloud/sync-service'
import { createTranscoder, resolveFfmpegPath } from './cloud/transcoder'
import { createCoverProtocolHandler } from './cover-protocol'
import { type Cover, createCoverThumbnails } from './cover-thumbnail'
import { initializeDatabase } from './database'
import { prepareDatabase } from './database/prepare'
import { createIpcHandlers } from './ipc-handlers'
import { createLibraryFolderRepository } from './library-folder-repository'
import { createLibraryRepository } from './library-repository'
import { createLibraryRescan, type LibraryRescan } from './library-rescan'
import { createLibraryScanner } from './library-scanner'
import { createMediaProtocolHandler } from './media-protocol'
import { createPlaylistRepository } from './playlist-repository'
import { buildTrayMenuTemplate } from './tray-menu'
import { createUpdateChecker, type UpdateChecker } from './update-checker'

app.setName('Pastelplay')

// Curtidas e histórico vindos do celular: com a janela na tela, a cada 10 s
// (a pessoa curte no celular olhando pra cá); escondida na bandeja, a cada 5 min
const ACTIVITY_VISIBLE_INTERVAL_MS = 10_000
const ACTIVITY_HIDDEN_INTERVAL_MS = 5 * 60_000
// O updateChecker decide se já passou um dia; de hora em hora cobre o computador
// que dorme e a abertura sem internet
const UPDATE_CHECK_INTERVAL_MS = 60 * 60_000

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
let getCoverThumbnail: ((id: number) => Cover | null) | null = null
let libraryRescan: LibraryRescan | null = null
let updateChecker: UpdateChecker | null = null
let trayPlayerState: TrayPlayerState = {
  currentTrackTitle: null,
  currentTrackId: null,
  isPlaying: false,
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: MEDIA_PROTOCOL_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
  {
    scheme: COVER_PROTOCOL_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
])

// 44 px na tela, com folga pra telas de densidade 2x
const THUMBNAIL_SIZE = 128

function resizeCover(cover: Buffer): Buffer | null {
  const image = nativeImage.createFromBuffer(cover)

  if (image.isEmpty()) {
    return null
  }

  // Reduz pelo lado menor: a interface corta o resto (object-cover)
  const { width, height } = image.getSize()
  const resized =
    Math.min(width, height) <= THUMBNAIL_SIZE
      ? image
      : image.resize(
          width < height
            ? { width: THUMBNAIL_SIZE }
            : { height: THUMBNAIL_SIZE },
        )

  return resized.toJPEG(82)
}

// Uma migração que falha (disco cheio) deixaria o app aberto sem janela
async function openDatabase() {
  try {
    const closeNotice = await prepareDatabase()
    return { database: initializeDatabase(), closeNotice }
  } catch (error) {
    dialog.showErrorBox(
      'Não foi possível abrir a biblioteca',
      `Veja se há espaço livre no disco e abra o Pastelplay de novo.\n\n${String(error)}`,
    )
    app.exit(1)
    return null
  }
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 900,
    height: 670,
    minWidth: 600,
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

  mainWindow = window

  window.on('ready-to-show', () => {
    window.show()
  })

  // Na abertura e ao voltar da bandeja/dock: fechar a janela só a esconde,
  // então pra quem usa isso também é "abrir o app"
  window.on('show', () => {
    void libraryRescan?.run()
  })

  window.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      window.hide()
    }
  })

  window.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  registerRoute({
    id: 'main',
    browserWindow: window,
    htmlFile: join(__dirname, '../renderer/index.html'),
    ...(process.env.ELECTRON_RENDERER_URL
      ? { devServerUrl: process.env.ELECTRON_RENDERER_URL }
      : {}),
  })
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.pastelplay')

  const opened = await openDatabase()

  if (!opened) {
    return
  }

  const { database, closeNotice } = opened

  const repository = createLibraryRepository(database)
  const getThumbnail = createCoverThumbnails({
    repository,
    resize: resizeCover,
  })
  getCoverThumbnail = getThumbnail
  const playlistRepository = createPlaylistRepository(database)
  const scanLibrary = createLibraryScanner({ repository })
  const libraryFolders = createLibraryFolderRepository(database)
  const rescan = createLibraryRescan({
    folders: libraryFolders,
    repository,
    scanLibrary,
    onIndexed: (indexed) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.libraryRescanned, indexed)
      }
    },
  })
  libraryRescan = rescan

  // ---------- nuvem (envio seletivo pra apps/api) ----------
  const cloudConfigPath = join(app.getPath('userData'), 'cloud.json')
  const cloudConfigStore = createCloudConfigStore({
    readFile: () => readFile(cloudConfigPath, 'utf8').catch(() => null),
    writeFile: (contents) =>
      writeFile(cloudConfigPath, contents, { mode: 0o600 }),
    removeFile: () => rm(cloudConfigPath, { force: true }),
    isEncryptionAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (value) => safeStorage.encryptString(value).toString('base64'),
    decrypt: (value) => safeStorage.decryptString(Buffer.from(value, 'base64')),
  })
  const cloudTempDir = join(app.getPath('temp'), 'pastelplay-cloud')
  mkdirSync(cloudTempDir, { recursive: true })
  const getCloudClient = async () => {
    const config = await cloudConfigStore.load()
    return config
      ? createCloudApiClient({ apiUrl: config.apiUrl, token: config.token })
      : null
  }
  const activitySync = createActivitySync({
    repository: createActivityRepository(database),
    getClient: getCloudClient,
    notify: (change: LibraryActivityChange) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.libraryActivityChanged, change)
      }
    },
  })
  const cloudService = createCloudSyncService({
    repository: createCloudRepository(database),
    getClient: getCloudClient,
    onTrackSynced: () => void activitySync.sync(),
    hashFile,
    // Resolvido só no primeiro envio: sem ffmpeg pro SO, só o envio falha
    transcode: (input, output) =>
      createTranscoder({ ffmpegPath: resolveFfmpegPath(ffmpegStatic), spawn })(
        input,
        output,
      ),
    tempDir: cloudTempDir,
    readFile: async (path) => new Uint8Array(await readFile(path)),
    removeFile: (path) => rm(path, { force: true }),
    notify: (status: CloudTrackStatus) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.cloudStatusChanged, status)
      }
    },
    notifyPlaylist: (status: CloudPlaylistStatus) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(
          IPC_CHANNELS.cloudPlaylistStatusChanged,
          status,
        )
      }
    },
    randomUUID,
    now: Date.now,
  })
  const cloudHandlers = createCloudIpcHandlers({
    configStore: cloudConfigStore,
    service: cloudService,
    activity: activitySync,
    createClient: createCloudApiClient,
  })

  const updateSettingsPath = join(app.getPath('userData'), 'updates.json')
  const updates = await createUpdateChecker({
    currentVersion: app.getVersion(),
    fetch,
    readFile: () => readFile(updateSettingsPath, 'utf8').catch(() => null),
    writeFile: (contents) => writeFile(updateSettingsPath, contents),
    notify: (update) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.updateChanged, update)
      }
    },
    now: Date.now,
  })
  updateChecker = updates

  protocol.handle(
    MEDIA_PROTOCOL_SCHEME,
    createMediaProtocolHandler({ repository }),
  )
  protocol.handle(
    COVER_PROTOCOL_SCHEME,
    createCoverProtocolHandler({ repository, getThumbnail }),
  )
  const ipcHandlers = createIpcHandlers({
    repository,
    playlistRepository,
    scanLibrary,
    cloudHooks: cloudService,
    libraryFolders,
    libraryRescan: rescan,
    onActivity: () => void activitySync.sync(),
    confirmLibraryReset: async () => {
      // A caixinha só faz sentido conectado; desmarcada por padrão, porque o
      // reset é local e o celular pode estar usando o que está na nuvem
      const isConnected = (await cloudConfigStore.load()) !== null
      const result = await dialog.showMessageBox({
        type: 'warning',
        title: 'Resetar aplicativo',
        message: 'Remover todas as músicas indexadas e playlists?',
        detail:
          'Os arquivos de áudio originais não serão apagados. Apenas os dados salvos no Pastel (biblioteca, favoritos e playlists) serão removidos.',
        buttons: ['Cancelar', 'Resetar aplicativo'],
        cancelId: 0,
        defaultId: 0,
        noLink: true,
        ...(isConnected
          ? {
              checkboxLabel:
                'Também remover da nuvem o que este computador enviou',
              checkboxChecked: false,
            }
          : {}),
      })

      return {
        confirmed: result.response === 1,
        removeFromCloud: isConnected && result.checkboxChecked,
      }
    },
    chooseLibraryDirectory: async () => {
      const result = await dialog.showOpenDialog({
        title: 'Selecionar pasta de músicas',
        properties: ['openDirectory'],
      })

      return result.canceled ? null : (result.filePaths[0] ?? null)
    },
    getUserName: () => userInfo().username,
  })

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  ipcMain.handle(IPC_CHANNELS.ping, ipcHandlers.ping)
  ipcMain.handle(IPC_CHANNELS.systemGetUserName, ipcHandlers.getUserName)
  ipcMain.handle(IPC_CHANNELS.updateGetAvailable, () => updates.getAvailable())
  ipcMain.handle(IPC_CHANNELS.updateDismiss, () => updates.dismiss())
  ipcMain.handle(IPC_CHANNELS.cloudGetConnection, () =>
    cloudHandlers.getConnection(),
  )
  ipcMain.handle(
    IPC_CHANNELS.cloudConnect,
    (_event, params: CloudConnectParams) => cloudHandlers.connect(params),
  )
  ipcMain.handle(IPC_CHANNELS.cloudDisconnect, () => cloudHandlers.disconnect())
  ipcMain.handle(IPC_CHANNELS.cloudCreatePairingCode, () =>
    cloudHandlers.createPairingCode(),
  )
  ipcMain.handle(IPC_CHANNELS.cloudListDevices, () =>
    cloudHandlers.listDevices(),
  )
  ipcMain.handle(IPC_CHANNELS.cloudRevokeDevice, (_event, deviceId: string) =>
    cloudHandlers.revokeDevice(deviceId),
  )
  ipcMain.handle(IPC_CHANNELS.cloudListStatuses, () =>
    cloudHandlers.listStatuses(),
  )
  ipcMain.handle(IPC_CHANNELS.cloudEnqueueTrack, (_event, trackId: number) =>
    cloudHandlers.enqueueTrack(trackId),
  )
  ipcMain.handle(IPC_CHANNELS.cloudRemoveTrack, (_event, trackId: number) =>
    cloudHandlers.removeTrack(trackId),
  )
  ipcMain.handle(IPC_CHANNELS.cloudListPlaylistStatuses, () =>
    cloudHandlers.listPlaylistStatuses(),
  )
  ipcMain.handle(IPC_CHANNELS.cloudSyncPlaylist, (_event, playlistId: number) =>
    cloudHandlers.syncPlaylist(playlistId),
  )
  ipcMain.handle(
    IPC_CHANNELS.cloudUnsyncPlaylist,
    (_event, playlistId: number) => cloudHandlers.unsyncPlaylist(playlistId),
  )
  ipcMain.handle(
    IPC_CHANNELS.libraryList,
    (_event, params: LibraryListParams) => ipcHandlers.listLibrary(params),
  )
  ipcMain.handle(IPC_CHANNELS.libraryGetTrack, (_event, id: number) =>
    ipcHandlers.getTrack(id),
  )
  ipcMain.handle(IPC_CHANNELS.libraryReset, ipcHandlers.resetLibrary)
  ipcMain.handle(IPC_CHANNELS.libraryScan, (event) =>
    ipcHandlers.scanLibrary((progress) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send(IPC_CHANNELS.libraryScanProgress, progress)
      }
    }),
  )
  ipcMain.handle(IPC_CHANNELS.libraryDeleteTrack, (_event, id: number) =>
    ipcHandlers.deleteTrack(id),
  )
  ipcMain.handle(IPC_CHANNELS.libraryToggleLiked, (_event, id: number) =>
    ipcHandlers.toggleLiked(id),
  )
  ipcMain.handle(IPC_CHANNELS.libraryRecordPlay, (_event, id: number) =>
    ipcHandlers.recordPlay(id),
  )
  ipcMain.handle(
    IPC_CHANNELS.libraryListRecentlyPlayed,
    (_event, limit: number) => ipcHandlers.listRecentlyPlayed(limit),
  )
  ipcMain.handle(IPC_CHANNELS.libraryListGenres, () => ipcHandlers.listGenres())
  ipcMain.handle(
    IPC_CHANNELS.libraryRecommendNext,
    (_event, params: LibraryRecommendParams) =>
      ipcHandlers.recommendNext(params),
  )
  ipcMain.handle(IPC_CHANNELS.playlistList, () => ipcHandlers.listPlaylists())
  ipcMain.handle(IPC_CHANNELS.playlistCreate, (_event, name: string) =>
    ipcHandlers.createPlaylist(name),
  )
  ipcMain.handle(
    IPC_CHANNELS.playlistRename,
    (_event, id: number, name: string) => ipcHandlers.renamePlaylist(id, name),
  )
  ipcMain.handle(IPC_CHANNELS.playlistDelete, (_event, id: number) =>
    ipcHandlers.deletePlaylist(id),
  )
  ipcMain.handle(
    IPC_CHANNELS.playlistAddTrack,
    (_event, playlistId: number, trackId: number) =>
      ipcHandlers.addTrackToPlaylist(playlistId, trackId),
  )
  ipcMain.handle(
    IPC_CHANNELS.playlistRemoveTrack,
    (_event, playlistId: number, trackId: number) =>
      ipcHandlers.removeTrackFromPlaylist(playlistId, trackId),
  )
  ipcMain.handle(
    IPC_CHANNELS.playlistReorderTracks,
    (_event, playlistId: number, orderedTrackIds: Array<number>) =>
      ipcHandlers.reorderPlaylistTracks(playlistId, orderedTrackIds),
  )
  ipcMain.handle(IPC_CHANNELS.playlistTracks, (_event, playlistId: number) =>
    ipcHandlers.getPlaylistTracks(playlistId),
  )

  ipcMain.on(
    IPC_CHANNELS.playerStateChanged,
    (_event, state: TrayPlayerState) => {
      trayPlayerState = state
      updateTrayMenu()
    },
  )

  createWindow()
  closeNotice()
  createTray()
  // Retoma envios que ficaram pela metade quando o app fechou
  void cloudService.resume()

  void updates.checkIfDue()
  setInterval(() => void updates.checkIfDue(), UPDATE_CHECK_INTERVAL_MS)

  let lastActivitySync = Date.now()
  const syncActivity = () => {
    lastActivitySync = Date.now()
    void activitySync.sync()
  }
  syncActivity()
  setInterval(() => {
    const isOnScreen =
      mainWindow !== null &&
      !mainWindow.isDestroyed() &&
      mainWindow.isVisible() &&
      !mainWindow.isMinimized()
    if (
      isOnScreen ||
      Date.now() - lastActivitySync >= ACTIVITY_HIDDEN_INTERVAL_MS
    ) {
      syncActivity()
    }
  }, ACTIVITY_VISIBLE_INTERVAL_MS)
  app.on('browser-window-focus', syncActivity)

  Menu.setApplicationMenu(
    Menu.buildFromTemplate(buildApplicationMenuTemplate()),
  )

  app.on('activate', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show()
    } else {
      createWindow()
    }
  })
})

app.on('before-quit', () => {
  isQuitting = true
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

function sendPlayerCommand(command: PlayerTrayCommand): void {
  mainWindow?.webContents.send(IPC_CHANNELS.playerCommand, command)
}

function buildApplicationMenuTemplate(): Array<MenuItemConstructorOptions> {
  const isMac = process.platform === 'darwin'

  return [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    {
      label: 'Arquivo',
      submenu: [isMac ? { role: 'close' } : { role: 'quit' }],
    },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Visualizar',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Janela',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac
          ? [
              { type: 'separator' } satisfies MenuItemConstructorOptions,
              { role: 'front' } satisfies MenuItemConstructorOptions,
            ]
          : [{ role: 'close' } satisfies MenuItemConstructorOptions]),
      ],
    },
  ]
}

function createTray(): void {
  const trayIconPath =
    process.platform === 'darwin' ? trayIconTemplate : trayIconColor
  const trayImage = nativeImage.createFromPath(trayIconPath)

  tray = new Tray(trayImage)
  tray.setToolTip('Pastelplay')
  tray.on('click', () => {
    mainWindow?.show()
  })
  updateTrayMenu()
}

function getTrayTrackIcon() {
  if (trayPlayerState.currentTrackId === null) {
    return undefined
  }

  const cover = getCoverThumbnail?.(trayPlayerState.currentTrackId)

  if (!cover) {
    return undefined
  }

  const image = nativeImage.createFromBuffer(cover.data)

  return image.isEmpty() ? undefined : image.resize({ width: 16, height: 16 })
}

function updateTrayMenu(): void {
  if (!tray) {
    return
  }

  const template = buildTrayMenuTemplate(
    trayPlayerState,
    {
      onTogglePlay: () => sendPlayerCommand('togglePlay'),
      onNext: () => sendPlayerCommand('skipNext'),
      onPrevious: () => sendPlayerCommand('skipPrevious'),
      onShowWindow: () => mainWindow?.show(),
      onToggleUpdateNotices: () => {
        void updateChecker?.setEnabled(!updateChecker.isEnabled())
        updateTrayMenu()
      },
      onQuit: () => {
        isQuitting = true
        app.quit()
      },
    },
    updateChecker?.isEnabled() ?? true,
    getTrayTrackIcon(),
  )

  tray.setContextMenu(Menu.buildFromTemplate(template))
}
