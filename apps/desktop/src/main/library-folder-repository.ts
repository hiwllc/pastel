import { eq } from 'drizzle-orm'
import type { AppDatabase } from './database'
import { libraryExcludedPaths, libraryFolders } from './database/schema'
import { isInsideFolder } from './library-folders'

export type LibraryFolderRepository = {
  list: () => Array<string>
  // Escolher a pasta de novo traz de volta o que foi removido de dentro dela
  add: (folder: string) => void
  listExcludedPaths: () => Array<string>
  excludePath: (path: string) => void
  deleteAll: () => void
}

export function createLibraryFolderRepository(
  database: AppDatabase,
): LibraryFolderRepository {
  const listExcludedPaths = () =>
    database
      .select({ path: libraryExcludedPaths.path })
      .from(libraryExcludedPaths)
      .all()
      .map((row) => row.path)

  return {
    list: () =>
      database
        .select({ path: libraryFolders.path })
        .from(libraryFolders)
        .all()
        .map((row) => row.path),
    add: (folder) => {
      database
        .insert(libraryFolders)
        .values({ path: folder, createdAt: Date.now() })
        .onConflictDoNothing()
        .run()

      for (const path of listExcludedPaths()) {
        if (isInsideFolder(path, folder)) {
          database
            .delete(libraryExcludedPaths)
            .where(eq(libraryExcludedPaths.path, path))
            .run()
        }
      }
    },
    listExcludedPaths,
    excludePath: (path) => {
      database
        .insert(libraryExcludedPaths)
        .values({ path, createdAt: Date.now() })
        .onConflictDoNothing()
        .run()
    },
    deleteAll: () => {
      database.delete(libraryFolders).run()
      database.delete(libraryExcludedPaths).run()
    },
  }
}
