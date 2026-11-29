import { and, asc, count, eq, max } from 'drizzle-orm'
import { buildCoverUrl } from '../shared/cover'
import type { LibraryTrack } from '../shared/library'
import type { PlaylistWithCount } from '../shared/playlist'
import type { AppDatabase } from './database'
import { playlists, playlistTracks, tracks } from './database/schema'

export type PlaylistRepository = {
  list: () => Array<PlaylistWithCount>
  create: (name: string) => PlaylistWithCount
  rename: (id: number, name: string) => void
  remove: (id: number) => void
  addTrack: (playlistId: number, trackId: number) => void
  removeTrack: (playlistId: number, trackId: number) => void
  reorderTracks: (playlistId: number, orderedTrackIds: Array<number>) => void
  getTracks: (playlistId: number) => Array<LibraryTrack>
  deleteAll: () => number
}

export function createPlaylistRepository(
  database: AppDatabase,
): PlaylistRepository {
  return {
    list: () =>
      database
        .select({
          id: playlists.id,
          name: playlists.name,
          createdAt: playlists.createdAt,
          updatedAt: playlists.updatedAt,
          trackCount: count(playlistTracks.id),
        })
        .from(playlists)
        .leftJoin(playlistTracks, eq(playlistTracks.playlistId, playlists.id))
        .groupBy(playlists.id)
        .orderBy(asc(playlists.name))
        .all(),

    create: (name) => {
      const now = Date.now()
      const result = database
        .insert(playlists)
        .values({ name, createdAt: now, updatedAt: now })
        .run()

      return {
        id: Number(result.lastInsertRowid),
        name,
        trackCount: 0,
        createdAt: now,
        updatedAt: now,
      }
    },

    rename: (id, name) => {
      database
        .update(playlists)
        .set({ name, updatedAt: Date.now() })
        .where(eq(playlists.id, id))
        .run()
    },

    remove: (id) => {
      database.delete(playlists).where(eq(playlists.id, id)).run()
    },

    addTrack: (playlistId, trackId) => {
      const [row] = database
        .select({ maxPosition: max(playlistTracks.position) })
        .from(playlistTracks)
        .where(eq(playlistTracks.playlistId, playlistId))
        .all()
      const nextPosition = (row?.maxPosition ?? -1) + 1

      database
        .insert(playlistTracks)
        .values({
          playlistId,
          trackId,
          position: nextPosition,
          addedAt: Date.now(),
        })
        .run()
    },

    removeTrack: (playlistId, trackId) => {
      database
        .delete(playlistTracks)
        .where(
          and(
            eq(playlistTracks.playlistId, playlistId),
            eq(playlistTracks.trackId, trackId),
          ),
        )
        .run()
    },

    reorderTracks: (playlistId, orderedTrackIds) => {
      database.transaction((tx) => {
        orderedTrackIds.forEach((trackId, index) => {
          tx.update(playlistTracks)
            .set({ position: index })
            .where(
              and(
                eq(playlistTracks.playlistId, playlistId),
                eq(playlistTracks.trackId, trackId),
              ),
            )
            .run()
        })
      })
    },

    getTracks: (playlistId) => {
      const rows = database
        .select({
          id: tracks.id,
          path: tracks.path,
          title: tracks.title,
          artist: tracks.artist,
          album: tracks.album,
          genre: tracks.genre,
          likedAt: tracks.likedAt,
          lastPlayedAt: tracks.lastPlayedAt,
          coverMimeType: tracks.coverMimeType,
          duration: tracks.duration,
          format: tracks.format,
          fileSize: tracks.fileSize,
          modifiedAt: tracks.modifiedAt,
          createdAt: tracks.createdAt,
          updatedAt: tracks.updatedAt,
        })
        .from(playlistTracks)
        .innerJoin(tracks, eq(tracks.id, playlistTracks.trackId))
        .where(eq(playlistTracks.playlistId, playlistId))
        .orderBy(asc(playlistTracks.position))
        .all()

      return rows.map((track) => ({
        ...track,
        coverUrl: track.coverMimeType ? buildCoverUrl(track.id) : null,
      }))
    },

    deleteAll: () => {
      return database.delete(playlists).run().changes
    },
  }
}
