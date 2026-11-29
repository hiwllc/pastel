-- Schema inicial do Pastel na nuvem. Toda tabela de dados começa com user_id
-- e toda chave primária inclui ele: um usuário hoje, multi-tenant depois,
-- sem migração.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

CREATE TABLE devices (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  -- SHA-256 do token; o token em si só é mostrado uma vez, na criação
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at INTEGER,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE pairing_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by_device_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE tracks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- SHA-256 do arquivo original
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  album TEXT,
  genre TEXT,
  duration_ms INTEGER,
  audio_key TEXT,
  cover_key TEXT,
  size_bytes INTEGER,
  liked_at INTEGER,
  last_played_at INTEGER,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX tracks_user_updated ON tracks (user_id, updated_at);

CREATE TABLE playlists (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- UUID gerado no cliente (dá pra criar offline)
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE playlist_tracks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  playlist_id TEXT NOT NULL,
  track_id TEXT NOT NULL,
  -- Índice fracionário ("a0", "a0V"...): mover uma faixa muda só a linha dela
  position TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (user_id, playlist_id, track_id)
);
