import type Database from 'better-sqlite3'

// Só o que existe também no node:sqlite, usado no teste (o binário do
// better-sqlite3 é compilado pro Electron e não abre no Vitest)
type SqliteDatabase = Pick<Database.Database, 'exec' | 'prepare'>

export function createTrackCoversTable(database: SqliteDatabase) {
  // thumbnail antes de data: o SQLite lê a linha em ordem, e assim a miniatura
  // sai sem passar pelos bytes da capa original
  database.exec(`
    CREATE TABLE IF NOT EXISTS track_covers (
      track_id INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
      thumbnail BLOB,
      data BLOB NOT NULL
    )
  `)
}

export function hasCoversInTracks(database: SqliteDatabase): boolean {
  return (
    database
      .prepare("SELECT name FROM pragma_table_info('tracks') WHERE name = ?")
      .get('cover_data') !== undefined
  )
}

// As capas ficavam em tracks.cover_data, e qualquer consulta que lesse uma
// coluna depois dela (gênero, curtida, última reprodução) passava pelos bytes
// de todas as capas. Tudo ou nada: se falhar, o banco fica como estava
export function moveCoversOutOfTracks(database: SqliteDatabase) {
  database.exec('BEGIN IMMEDIATE')

  try {
    createTrackCoversTable(database)
    database.exec(`
      INSERT OR REPLACE INTO track_covers (track_id, data)
      SELECT id, cover_data FROM tracks WHERE cover_data IS NOT NULL
    `)
    database.exec('ALTER TABLE tracks DROP COLUMN cover_data')
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}
