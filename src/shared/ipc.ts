import type { LibraryScanResult, LibraryTrack } from './library'

export const IPC_CHANNELS = {
  ping: 'ping',
  libraryList: 'library:list',
  libraryScan: 'library:scan',
} as const

export type AppApi = {
  ping: () => Promise<'pong'>
  library: {
    list: () => Promise<Array<LibraryTrack>>
    scan: () => Promise<LibraryScanResult>
  }
}
