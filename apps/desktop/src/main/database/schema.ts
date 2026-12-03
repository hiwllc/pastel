import {
  blob,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core'

export const tracks = sqliteTable('tracks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  path: text('path').notNull().unique(),
  title: text('title').notNull(),
  artist: text('artist').notNull(),
  album: text('album'),
  genre: text('genre'),
  likedAt: integer('liked_at'),
  // Última vez que a curtida mudou (curtir ou descurtir): no sync com a nuvem
  // vale a mudança mais recente
  likedChangedAt: integer('liked_changed_at'),
  lastPlayedAt: integer('last_played_at'),
  // Curtida/reprodução que a nuvem ainda não confirmou
  activityDirty: integer('activity_dirty', { mode: 'boolean' })
    .notNull()
    .default(true),
  coverMimeType: text('cover_mime_type'),
  duration: integer('duration'),
  format: text('format').notNull(),
  fileSize: integer('file_size').notNull(),
  modifiedAt: integer('modified_at').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  // SHA-256 do arquivo original: id da faixa na nuvem (calculado no 1º envio)
  contentHash: text('content_hash'),
  // null = fora da nuvem; 'queued' | 'uploading' | 'synced' | 'error'
  cloudStatus: text('cloud_status'),
  cloudError: text('cloud_error'),
})

// Fora de tracks: capas têm centenas de KB, e o SQLite passa por elas pra ler
// qualquer coluna que venha depois na mesma linha
export const trackCovers = sqliteTable('track_covers', {
  trackId: integer('track_id')
    .primaryKey()
    .references(() => tracks.id, { onDelete: 'cascade' }),
  // JPEG pequeno das listas, criado na primeira vez que aparece
  thumbnail: blob('thumbnail', { mode: 'buffer' }),
  data: blob('data', { mode: 'buffer' }).notNull(),
})

// Pastas escolhidas em "Adicionar pasta", relidas ao abrir o app
export const libraryFolders = sqliteTable('library_folders', {
  path: text('path').primaryKey(),
  createdAt: integer('created_at').notNull(),
})

// Arquivos tirados da biblioteca que continuam no disco: sem isso o rescan
// automático traria a faixa de volta
export const libraryExcludedPaths = sqliteTable('library_excluded_paths', {
  path: text('path').primaryKey(),
  createdAt: integer('created_at').notNull(),
})

// Motivos de uma faixa estar na nuvem ('track' = enviada avulsa,
// 'playlist:<id>' = playlist sincronizada). Ela só sai do R2 quando o último
// motivo sai.
export const cloudPins = sqliteTable(
  'cloud_pins',
  {
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.trackId, table.reason] })],
)

// Remoções na nuvem ainda não confirmadas pela API (ex.: feitas offline).
// Sai daqui só quando a API confirma; o resto é tentado de novo ao abrir o
// app ou conectar. remote_id = hash da faixa ou UUID da playlist
export const cloudPendingDeletes = sqliteTable(
  'cloud_pending_deletes',
  {
    kind: text('kind').notNull(),
    remoteId: text('remote_id').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.kind, table.remoteId] })],
)

export const playlists = sqliteTable('playlists', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  // UUID da playlist na nuvem; não nulo = sincronização ligada
  cloudId: text('cloud_id'),
  cloudStatus: text('cloud_status'),
  cloudError: text('cloud_error'),
})

export const playlistTracks = sqliteTable('playlist_tracks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  playlistId: integer('playlist_id')
    .notNull()
    .references(() => playlists.id, { onDelete: 'cascade' }),
  trackId: integer('track_id')
    .notNull()
    .references(() => tracks.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  addedAt: integer('added_at').notNull(),
})
