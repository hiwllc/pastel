import { and, asc, count, desc, eq, isNotNull, like, or } from 'drizzle-orm'
import type {
  LibraryListParams,
  LibraryListResult,
  LibraryToggleLikedResult,
  LibraryTrack,
} from '../shared/library'
import { buildCoverUrl } from './cover-url'
import type { AppDatabase } from './database'
import { tracks } from './database/schema'

export type TrackUpsert = Omit<
  LibraryTrack,
  'id' | 'createdAt' | 'updatedAt' | 'coverUrl' | 'likedAt' | 'lastPlayedAt'
> & {
  coverData: Buffer | null
}

export type LibraryRepository = {
  list: (params: LibraryListParams) => LibraryListResult
  findById: (id: number) => { path: string } | undefined
  upsert: (track: TrackUpsert) => void
  deleteById: (id: number) => number
  deleteAll: () => number
  toggleLiked: (id: number) => LibraryToggleLikedResult
  recordPlay: (id: number) => void
  listRecentlyPlayed: (limit: number) => Array<LibraryTrack>
}

export function createLibraryRepository(
  database: AppDatabase,
): LibraryRepository {
  return {
    list: ({ limit, offset, search, onlyLiked }) => {
      const conditions = [
        search
          ? or(
              like(tracks.title, `%${search}%`),
              like(tracks.artist, `%${search}%`),
            )
          : undefined,
        onlyLiked ? isNotNull(tracks.likedAt) : undefined,
      ].filter((condition) => condition !== undefined)
      const whereCondition =
        conditions.length > 0 ? and(...conditions) : undefined

      const rows = database
        .select()
        .from(tracks)
        .where(whereCondition)
        .orderBy(asc(tracks.title))
        .limit(limit)
        .offset(offset)
        .all()
      const [row] = database
        .select({ total: count() })
        .from(tracks)
        .where(whereCondition)
        .all()

      return {
        total: row?.total ?? 0,
        tracks: rows.map(({ coverData, ...track }) => ({
          ...track,
          coverUrl: buildCoverUrl(coverData, track.coverMimeType),
        })),
      }
    },
    findById: (id) =>
      database
        .select({ path: tracks.path })
        .from(tracks)
        .where(eq(tracks.id, id))
        .get(),
    deleteById: (id) => {
      return database.delete(tracks).where(eq(tracks.id, id)).run().changes
    },
    deleteAll: () => {
      return database.delete(tracks).run().changes
    },
    toggleLiked: (id) => {
      const row = database
        .select({ likedAt: tracks.likedAt })
        .from(tracks)
        .where(eq(tracks.id, id))
        .get()
      const likedAt = row?.likedAt ? null : Date.now()

      database
        .update(tracks)
        .set({ likedAt, updatedAt: Date.now() })
        .where(eq(tracks.id, id))
        .run()

      return { likedAt }
    },
    recordPlay: (id) => {
      database
        .update(tracks)
        .set({ lastPlayedAt: Date.now() })
        .where(eq(tracks.id, id))
        .run()
    },
    listRecentlyPlayed: (limit) => {
      const rows = database
        .select()
        .from(tracks)
        .where(isNotNull(tracks.lastPlayedAt))
        .orderBy(desc(tracks.lastPlayedAt))
        .limit(limit)
        .all()

      return rows.map(({ coverData, ...track }) => ({
        ...track,
        coverUrl: buildCoverUrl(coverData, track.coverMimeType),
      }))
    },
    upsert: (track) => {
      const now = Date.now()

      database
        .insert(tracks)
        .values({
          ...track,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: tracks.path,
          set: {
            title: track.title,
            artist: track.artist,
            album: track.album,
            genre: track.genre,
            coverData: track.coverData,
            coverMimeType: track.coverMimeType,
            duration: track.duration,
            format: track.format,
            fileSize: track.fileSize,
            modifiedAt: track.modifiedAt,
            updatedAt: now,
          },
        })
        .run()
    },
  }
}
