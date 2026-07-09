import { blob, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const tracks = sqliteTable('tracks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  path: text('path').notNull().unique(),
  title: text('title').notNull(),
  artist: text('artist').notNull(),
  album: text('album'),
  coverData: blob('cover_data', { mode: 'buffer' }),
  coverMimeType: text('cover_mime_type'),
  duration: integer('duration'),
  format: text('format').notNull(),
  fileSize: integer('file_size').notNull(),
  modifiedAt: integer('modified_at').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})
