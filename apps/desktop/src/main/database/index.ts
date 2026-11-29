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
  sqlite.pragma('foreign_keys = ON')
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

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS playlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `)

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS playlist_tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      playlist_id INTEGER NOT NULL,
      track_id INTEGER NOT NULL,
      position INTEGER NOT NULL,
      added_at INTEGER NOT NULL,
      FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
      FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
    )
  `)

  sqlite.exec(
    'CREATE INDEX IF NOT EXISTS playlist_tracks_playlist_id ON playlist_tracks(playlist_id)',
  )
  sqlite.exec(
    'CREATE INDEX IF NOT EXISTS playlist_tracks_track_id ON playlist_tracks(track_id)',
  )

  const hasCoverData = sqlite
    .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
    .get('cover_data')
  const hasCoverMimeType = sqlite
    .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
    .get('cover_mime_type')
  const hasGenre = sqlite
    .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
    .get('genre')
  const hasLikedAt = sqlite
    .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
    .get('liked_at')
  const hasLastPlayedAt = sqlite
    .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
    .get('last_played_at')

  if (!hasCoverData) {
    sqlite.exec('ALTER TABLE tracks ADD COLUMN cover_data BLOB')
  }

  if (!hasCoverMimeType) {
    sqlite.exec('ALTER TABLE tracks ADD COLUMN cover_mime_type TEXT')
  }

  if (!hasGenre) {
    sqlite.exec('ALTER TABLE tracks ADD COLUMN genre TEXT')
  }

  if (!hasLikedAt) {
    sqlite.exec('ALTER TABLE tracks ADD COLUMN liked_at INTEGER')
  }

  if (!hasLastPlayedAt) {
    sqlite.exec('ALTER TABLE tracks ADD COLUMN last_played_at INTEGER')
  }

  return drizzle(sqlite, { schema })
}

export type AppDatabase = ReturnType<typeof initializeDatabase>
