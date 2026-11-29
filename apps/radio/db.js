const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const dbPath = process.env.DB_PATH || './data/pastel-radio.sqlite';
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS play_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    track_index INTEGER NOT NULL,
    title TEXT NOT NULL,
    artist TEXT,
    played_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS track_votes (
    track_key TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    artist TEXT,
    vote INTEGER NOT NULL CHECK (vote IN (1, -1)),
    voted_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

module.exports = db;
