import { asc } from 'drizzle-orm'
import type { LibraryTrack } from '../shared/library'
import type { AppDatabase } from './database'
import { tracks } from './database/schema'

export type TrackUpsert = Omit<LibraryTrack, 'id' | 'createdAt' | 'updatedAt'>

export type LibraryRepository = {
  list: () => Array<LibraryTrack>
  upsert: (track: TrackUpsert) => void
}

export function createLibraryRepository(
  database: AppDatabase,
): LibraryRepository {
  return {
    list: () => database.select().from(tracks).orderBy(asc(tracks.title)).all(),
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
