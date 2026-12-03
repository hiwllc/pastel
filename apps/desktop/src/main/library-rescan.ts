import type { LibraryFolderRepository } from './library-folder-repository'
import { removeNestedFolders } from './library-folders'
import type { LibraryRepository } from './library-repository'
import type { LibraryScanner } from './library-scanner'

type LibraryRescanDependencies = {
  folders: Pick<LibraryFolderRepository, 'list' | 'listExcludedPaths'>
  repository: Pick<LibraryRepository, 'listFileStates'>
  scanLibrary: LibraryScanner
  // Chamado por pasta, só quando entrou ou mudou alguma faixa
  onIndexed: (indexed: number) => void
}

// Rescan automático das pastas já escolhidas: lê só arquivos novos ou
// alterados e nunca remove faixas (a pasta pode estar num HD desconectado)
export function createLibraryRescan({
  folders,
  repository,
  scanLibrary,
  onIndexed,
}: LibraryRescanDependencies) {
  let running: AbortController | null = null

  return {
    run: async (): Promise<void> => {
      if (running) {
        return
      }

      const controller = new AbortController()
      running = controller

      try {
        for (const folder of removeNestedFolders(folders.list())) {
          if (controller.signal.aborted) {
            return
          }

          const known = new Map(
            repository.listFileStates().map((file) => [file.path, file]),
          )
          const excluded = new Set(folders.listExcludedPaths())

          try {
            const { indexed } = await scanLibrary(folder, undefined, {
              signal: controller.signal,
              shouldSkip: (path, file) => {
                const current = known.get(path)

                return (
                  excluded.has(path) ||
                  (current?.fileSize === file.fileSize &&
                    current.modifiedAt === file.modifiedAt)
                )
              },
            })

            if (indexed > 0) {
              onIndexed(indexed)
            }
          } catch (error) {
            // Pasta apagada ou HD desconectado: segue pras outras
            console.warn(`Rescan falhou em ${folder}:`, error)
          }
        }
      } finally {
        running = null
      }
    },
    cancel: () => running?.abort(),
  }
}

export type LibraryRescan = ReturnType<typeof createLibraryRescan>
