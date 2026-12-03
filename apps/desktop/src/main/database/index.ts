import { join } from 'node:path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { app } from 'electron'
import { genreFromPath } from '../genre'
import { inferLibraryFolders } from '../library-folders'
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

  const hasLikedChangedAt = sqlite
    .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
    .get('liked_changed_at')

  if (!hasLikedChangedAt) {
    sqlite.exec('ALTER TABLE tracks ADD COLUMN liked_changed_at INTEGER')
    // Descurtir sempre gravou updated_at: é a melhor data que existe pra
    // descurtidas antigas, que a nuvem ainda mostra como curtidas. Não pode ser
    // "agora", senão venceria uma curtida já feita no celular
    sqlite.exec(
      'UPDATE tracks SET liked_changed_at = COALESCE(liked_at, updated_at)',
    )
  }

  const hasActivityDirty = sqlite
    .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
    .get('activity_dirty')

  if (!hasActivityDirty) {
    // Começa em 1: o que mudou depois do envio nunca tinha ido pra nuvem
    sqlite.exec(
      'ALTER TABLE tracks ADD COLUMN activity_dirty INTEGER NOT NULL DEFAULT 1',
    )
  }

  for (const column of ['content_hash', 'cloud_status', 'cloud_error']) {
    const exists = sqlite
      .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
      .get(column)

    if (!exists) {
      sqlite.exec(`ALTER TABLE tracks ADD COLUMN ${column} TEXT`)
    }
  }

  for (const column of ['cloud_id', 'cloud_status', 'cloud_error']) {
    const exists = sqlite
      .prepare("SELECT name FROM pragma_table_info('playlists') WHERE name = ?")
      .get(column)

    if (!exists) {
      sqlite.exec(`ALTER TABLE playlists ADD COLUMN ${column} TEXT`)
    }
  }

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS cloud_pins (
      track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (track_id, reason)
    )
  `)

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS cloud_pending_deletes (
      kind TEXT NOT NULL,
      remote_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (kind, remote_id)
    )
  `)

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS library_excluded_paths (
      path TEXT PRIMARY KEY NOT NULL,
      created_at INTEGER NOT NULL
    )
  `)
  createLibraryFolders(sqlite)

  backfillGenreFromFolder(sqlite)

  return drizzle(sqlite, { schema })
}

export type AppDatabase = ReturnType<typeof initializeDatabase>

// Só preenche a partir das faixas ao criar a tabela: depois disso, lista vazia
// quer dizer que a pessoa resetou o app
function createLibraryFolders(database: Database.Database) {
  const exists = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get('library_folders')

  if (exists) {
    return
  }

  const create = database.transaction(() => {
    database.exec(`
      CREATE TABLE library_folders (
        path TEXT PRIMARY KEY NOT NULL,
        created_at INTEGER NOT NULL
      )
    `)
    const rows = database.prepare('SELECT path FROM tracks').all() as Array<{
      path: string
    }>
    const insert = database.prepare(
      'INSERT INTO library_folders (path, created_at) VALUES (?, ?)',
    )

    for (const folder of inferLibraryFolders(rows.map((row) => row.path))) {
      insert.run(folder, Date.now())
    }
  })

  create()
}

// Faixas indexadas antes da reserva por pasta (ou sem tag de gênero) ficam com
// o nome da pasta como gênero. Idempotente: só toca linhas com gênero vazio,
// e um re-scan sobrescreve com a tag se o arquivo ganhar uma depois
function backfillGenreFromFolder(database: Database.Database) {
  const rows = database
    .prepare(
      "SELECT id, path FROM tracks WHERE genre IS NULL OR TRIM(genre) = ''",
    )
    .all() as Array<{ id: number; path: string }>

  if (rows.length === 0) {
    return
  }

  const update = database.prepare('UPDATE tracks SET genre = ? WHERE id = ?')
  const updateAll = database.transaction((items: typeof rows) => {
    for (const item of items) {
      update.run(genreFromPath(item.path), item.id)
    }
  })

  updateAll(rows)
}
