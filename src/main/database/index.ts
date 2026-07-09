import { join } from 'node:path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { app } from 'electron'
import * as schema from './schema'

let sqlite: Database.Database | null = null

export function initializeDatabase() {
  if (sqlite) {
    return drizzle(sqlite, { schema })
  }

  sqlite = new Database(join(app.getPath('userData'), 'pastelplay.sqlite'))
  sqlite.pragma('journal_mode = WAL')
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      cover_data BLOB,
      cover_mime_type TEXT,
      duration INTEGER,
      format TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      modified_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `)

  const hasCoverData = sqlite
    .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
    .get('cover_data')
  const hasCoverMimeType = sqlite
    .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
    .get('cover_mime_type')

  if (!hasCoverData) {
    sqlite.exec('ALTER TABLE tracks ADD COLUMN cover_data BLOB')
  }

  if (!hasCoverMimeType) {
    sqlite.exec('ALTER TABLE tracks ADD COLUMN cover_mime_type TEXT')
  }

  return drizzle(sqlite, { schema })
}

export type AppDatabase = ReturnType<typeof initializeDatabase>
