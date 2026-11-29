import { and, count, eq, inArray, isNotNull } from 'drizzle-orm'
import type { CloudSyncStatus } from '../../shared/cloud'
import type { AppDatabase } from '../database'
import { cloudPins, tracks } from '../database/schema'

export type TrackForUpload = {
  id: number
  path: string
  title: string
  artist: string
  album: string | null
  genre: string | null
  duration: number | null
  likedAt: number | null
  lastPlayedAt: number | null
  coverData: Buffer | null
  coverMimeType: string | null
  contentHash: string | null
}

// Único lugar com Drizzle pro estado de envio da nuvem (colunas cloud_* em
// tracks + tabela cloud_pins)
export function createCloudRepository(database: AppDatabase) {
  return {
    getTrackForUpload: (id: number): TrackForUpload | undefined =>
      database
        .select({
          id: tracks.id,
          path: tracks.path,
          title: tracks.title,
          artist: tracks.artist,
          album: tracks.album,
          genre: tracks.genre,
          duration: tracks.duration,
          likedAt: tracks.likedAt,
          lastPlayedAt: tracks.lastPlayedAt,
          coverData: tracks.coverData,
          coverMimeType: tracks.coverMimeType,
          contentHash: tracks.contentHash,
        })
        .from(tracks)
        .where(eq(tracks.id, id))
        .get(),
    getStatus: (id: number): CloudSyncStatus | null =>
      (database
        .select({ status: tracks.cloudStatus })
        .from(tracks)
        .where(eq(tracks.id, id))
        .get()?.status as CloudSyncStatus | null | undefined) ?? null,
    setContentHash: (id: number, hash: string) => {
      database
        .update(tracks)
        .set({ contentHash: hash })
        .where(eq(tracks.id, id))
        .run()
    },
    setStatus: (
      id: number,
      status: CloudSyncStatus | null,
      error: string | null,
    ) => {
      database
        .update(tracks)
        .set({ cloudStatus: status, cloudError: error })
        .where(eq(tracks.id, id))
        .run()
    },
    listStatuses: () =>
      database
        .select({
          trackId: tracks.id,
          status: tracks.cloudStatus,
          error: tracks.cloudError,
        })
        .from(tracks)
        .where(isNotNull(tracks.cloudStatus))
        .all() as Array<{
        trackId: number
        status: CloudSyncStatus
        error: string | null
      }>,
    listPendingIds: (): Array<number> =>
      database
        .select({ id: tracks.id })
        .from(tracks)
        .where(inArray(tracks.cloudStatus, ['queued', 'uploading']))
        .all()
        .map((row) => row.id),
    addPin: (trackId: number, reason: string, now: number) => {
      database
        .insert(cloudPins)
        .values({ trackId, reason, createdAt: now })
        .onConflictDoNothing()
        .run()
    },
    removePin: (trackId: number, reason: string) => {
      database
        .delete(cloudPins)
        .where(
          and(eq(cloudPins.trackId, trackId), eq(cloudPins.reason, reason)),
        )
        .run()
    },
    countPins: (trackId: number): number =>
      database
        .select({ total: count() })
        .from(cloudPins)
        .where(eq(cloudPins.trackId, trackId))
        .get()?.total ?? 0,
    // Ao desconectar: o estado local passa a não valer (outra conta, outra API)
    clearCloudState: () => {
      database.update(tracks).set({ cloudStatus: null, cloudError: null }).run()
      database.delete(cloudPins).run()
    },
  }
}

export type CloudRepository = ReturnType<typeof createCloudRepository>
