import { DatabaseSync } from 'node:sqlite'
import type Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { hasCoversInTracks, moveCoversOutOfTracks } from './cover-migration'

function createOldDatabase() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(`
    CREATE TABLE tracks (
      id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE,
      cover_data BLOB, cover_mime_type TEXT, genre TEXT, liked_at INTEGER
    );
    CREATE TABLE cloud_pins (
      track_id INTEGER REFERENCES tracks(id) ON DELETE CASCADE
    );
    INSERT INTO tracks VALUES
      (1, '/a.mp3', x'010203', 'image/jpeg', 'House', 10),
      (2, '/b.mp3', NULL, NULL, 'Trance', NULL);
    INSERT INTO cloud_pins VALUES (1);
  `)
  return {
    sqlite,
    database: sqlite as unknown as Pick<Database.Database, 'exec' | 'prepare'>,
  }
}

describe('cover migration', () => {
  it('moves covers to their own table and keeps everything else', () => {
    const { sqlite, database } = createOldDatabase()
    expect(hasCoversInTracks(database)).toBe(true)

    moveCoversOutOfTracks(database)

    expect(hasCoversInTracks(database)).toBe(false)
    expect(
      sqlite.prepare('SELECT * FROM tracks ORDER BY id').all(),
    ).toMatchObject([
      {
        id: 1,
        path: '/a.mp3',
        cover_mime_type: 'image/jpeg',
        genre: 'House',
        liked_at: 10,
      },
      { id: 2, path: '/b.mp3', cover_mime_type: null, genre: 'Trance' },
    ])
    expect(sqlite.prepare('SELECT * FROM track_covers').all()).toMatchObject([
      { track_id: 1, thumbnail: null, data: new Uint8Array([1, 2, 3]) },
    ])
    expect(sqlite.prepare('SELECT * FROM cloud_pins').all()).toHaveLength(1)
  })

  it('deletes the cover along with its track', () => {
    const { sqlite, database } = createOldDatabase()
    moveCoversOutOfTracks(database)

    sqlite.exec('DELETE FROM tracks WHERE id = 1')

    expect(sqlite.prepare('SELECT * FROM track_covers').all()).toEqual([])
  })

  it('leaves the database untouched when it fails halfway', () => {
    const { sqlite, database } = createOldDatabase()
    // Um índice na coluna impede o DROP COLUMN, depois de copiar as capas
    sqlite.exec('CREATE INDEX blocks_drop ON tracks(cover_data)')

    expect(() => moveCoversOutOfTracks(database)).toThrow()

    expect(hasCoversInTracks(database)).toBe(true)
    expect(
      sqlite.prepare('SELECT cover_data FROM tracks WHERE id = 1').get(),
    ).toMatchObject({ cover_data: new Uint8Array([1, 2, 3]) })
    expect(
      sqlite
        .prepare("SELECT name FROM sqlite_master WHERE name = 'track_covers'")
        .get(),
    ).toBeUndefined()
  })
})
