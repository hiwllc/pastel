import type {
  LibraryListParams,
  LibraryResetResult,
  LibraryScanResult,
} from '../shared/library'
import type { LibraryRepository } from './library-repository'

type IpcHandlerDependencies = {
  repository: LibraryRepository
  chooseLibraryDirectory: () => Promise<string | null>
  confirmLibraryReset: () => Promise<boolean>
  scanLibrary: (directory: string) => Promise<LibraryScanResult>
}

export function createIpcHandlers({
  repository,
  chooseLibraryDirectory,
  confirmLibraryReset,
  scanLibrary,
}: IpcHandlerDependencies) {
  return {
    ping: (): 'pong' => 'pong',
    listLibrary: (params: LibraryListParams) => repository.list(params),
    resetLibrary: async (): Promise<LibraryResetResult> => {
      const confirmed = await confirmLibraryReset()

      if (!confirmed) {
        return { confirmed: false, deleted: 0 }
      }

      return {
        confirmed: true,
        deleted: repository.deleteAll(),
      }
    },
    scanLibrary: async (): Promise<LibraryScanResult> => {
      const directory = await chooseLibraryDirectory()

      if (!directory) {
        return {
          directory: null,
          discovered: 0,
          indexed: 0,
          failed: 0,
          cancelled: true,
        }
      }

      return scanLibrary(directory)
    },
  }
}
