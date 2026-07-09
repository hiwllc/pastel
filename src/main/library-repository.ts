import { asc, count } from 'drizzle-orm'
import type {
  LibraryListParams,
  LibraryListResult,
  LibraryTrack,
} from '../shared/library'
import type { AppDatabase } from './database'
import { tracks } from './database/schema'

export type TrackUpsert = Omit<
  LibraryTrack,
  'id' | 'createdAt' | 'updatedAt' | 'coverUrl'
> & {
  coverData: Buffer | null
}

export type LibraryRepository = {
  list: (params: LibraryListParams) => LibraryListResult
  upsert: (track: TrackUpsert) => void
  deleteAll: () => number
}

export function createLibraryRepository(
  database: AppDatabase,
): LibraryRepository {
  return {
    list: ({ limit, offset }) => {
      const rows = database
        .select()
        .from(tracks)
        .orderBy(asc(tracks.title))
        .limit(limit)
        .offset(offset)
        .all()
      const [row] = database.select({ total: count() }).from(tracks).all()

      return {
        total: row?.total ?? 0,
        tracks: rows.map(({ coverData, ...track }) => ({
          ...track,
          coverUrl:
            coverData && track.coverMimeType
              ? `data:${track.coverMimeType};base64,${coverData.toString('base64')}`
              : null,
        })),
      }
    },
    deleteAll: () => {
      return database.delete(tracks).run().changes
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
