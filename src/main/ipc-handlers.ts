import type { LibraryScanResult } from '../shared/library'
import type { LibraryRepository } from './library-repository'

type IpcHandlerDependencies = {
  repository: LibraryRepository
  chooseLibraryDirectory: () => Promise<string | null>
  scanLibrary: (directory: string) => Promise<LibraryScanResult>
}

export function createIpcHandlers({
  repository,
  chooseLibraryDirectory,
  scanLibrary,
}: IpcHandlerDependencies) {
  return {
    ping: (): 'pong' => 'pong',
    listLibrary: () => repository.list(),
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
