import type {
  LibraryListParams,
  LibraryListResult,
  LibraryResetResult,
  LibraryScanResult,
} from './library'

export const IPC_CHANNELS = {
  ping: 'ping',
  libraryList: 'library:list',
  libraryReset: 'library:reset',
  libraryScan: 'library:scan',
} as const

export type AppApi = {
  ping: () => Promise<'pong'>
  library: {
    list: (params: LibraryListParams) => Promise<LibraryListResult>
    reset: () => Promise<LibraryResetResult>
    scan: () => Promise<LibraryScanResult>
  }
}
