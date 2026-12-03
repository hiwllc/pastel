import { and, asc, count, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { CloudPlaylistProgress, CloudSyncStatus } from '../../shared/cloud'
import type { AppDatabase } from '../database'
import {
  cloudPendingDeletes,
  cloudPins,
  playlists,
  playlistTracks,
  trackCovers,
  tracks,
} from '../database/schema'

export type PendingDeleteKind = 'track' | 'playlist'

export type PlaylistForSync = {
  id: number
  name: string
  cloudId: string | null
  // Na ordem da playlist
  tracks: Array<{ id: number; path: string; contentHash: string | null }>
}

export type TrackForUpload = {
  id: number
  path: string
  title: string
  artist: string
  album: string | null
  genre: string | null
  duration: number | null
  likedAt: number | null
  likedChangedAt: number | null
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
          likedChangedAt: tracks.likedChangedAt,
          lastPlayedAt: tracks.lastPlayedAt,
          coverData: trackCovers.data,
          coverMimeType: tracks.coverMimeType,
          contentHash: tracks.contentHash,
        })
        .from(tracks)
        .leftJoin(trackCovers, eq(trackCovers.trackId, tracks.id))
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
    listPinReasons: (trackId: number): Array<string> =>
      database
        .select({ reason: cloudPins.reason })
        .from(cloudPins)
        .where(eq(cloudPins.trackId, trackId))
        .all()
        .map((row) => row.reason),
    listAllPins: (): Array<{ trackId: number; reason: string }> =>
      database
        .select({ trackId: cloudPins.trackId, reason: cloudPins.reason })
        .from(cloudPins)
        .all(),
    getError: (id: number): string | null =>
      database
        .select({ error: tracks.cloudError })
        .from(tracks)
        .where(eq(tracks.id, id))
        .get()?.error ?? null,
    countPins: (trackId: number): number =>
      database
        .select({ total: count() })
        .from(cloudPins)
        .where(eq(cloudPins.trackId, trackId))
        .get()?.total ?? 0,
    // ---------- playlists ----------
    getPlaylistForSync: (id: number): PlaylistForSync | undefined => {
      const playlist = database
        .select({
          id: playlists.id,
          name: playlists.name,
          cloudId: playlists.cloudId,
        })
        .from(playlists)
        .where(eq(playlists.id, id))
        .get()

      if (!playlist) {
        return undefined
      }

      const rows = database
        .select({
          id: tracks.id,
          path: tracks.path,
          contentHash: tracks.contentHash,
        })
        .from(playlistTracks)
        .innerJoin(tracks, eq(tracks.id, playlistTracks.trackId))
        .where(eq(playlistTracks.playlistId, id))
        .orderBy(asc(playlistTracks.position))
        .all()

      return { ...playlist, tracks: rows }
    },
    getPlaylistCloudId: (id: number): string | null =>
      database
        .select({ cloudId: playlists.cloudId })
        .from(playlists)
        .where(eq(playlists.id, id))
        .get()?.cloudId ?? null,
    setPlaylistCloudId: (id: number, cloudId: string | null) => {
      database
        .update(playlists)
        .set(
          cloudId === null
            ? { cloudId: null, cloudStatus: null, cloudError: null }
            : { cloudId },
        )
        .where(eq(playlists.id, id))
        .run()
    },
    setPlaylistStatus: (
      id: number,
      status: CloudSyncStatus | null,
      error: string | null,
    ) => {
      database
        .update(playlists)
        .set({ cloudStatus: status, cloudError: error })
        .where(eq(playlists.id, id))
        .run()
    },
    getPlaylistStatus: (
      id: number,
    ): { status: CloudSyncStatus | null; error: string | null } => {
      const row = database
        .select({ status: playlists.cloudStatus, error: playlists.cloudError })
        .from(playlists)
        .where(eq(playlists.id, id))
        .get()
      return {
        status: (row?.status as CloudSyncStatus | null | undefined) ?? null,
        error: row?.error ?? null,
      }
    },
    getPlaylistProgress: (id: number): CloudPlaylistProgress => {
      const row = database
        .select({
          total: count(),
          synced: sql<number>`coalesce(sum(${tracks.cloudStatus} = 'synced'), 0)`,
          failed: sql<number>`coalesce(sum(${tracks.cloudStatus} = 'error'), 0)`,
        })
        .from(playlistTracks)
        .innerJoin(tracks, eq(tracks.id, playlistTracks.trackId))
        .where(eq(playlistTracks.playlistId, id))
        .get()
      return {
        total: row?.total ?? 0,
        synced: Number(row?.synced ?? 0),
        failed: Number(row?.failed ?? 0),
      }
    },
    listSyncedPlaylistIds: (): Array<number> =>
      database
        .select({ id: playlists.id })
        .from(playlists)
        .where(isNotNull(playlists.cloudId))
        .all()
        .map((row) => row.id),
    listPendingPlaylistIds: (): Array<number> =>
      database
        .select({ id: playlists.id })
        .from(playlists)
        .where(
          and(
            isNotNull(playlists.cloudId),
            inArray(playlists.cloudStatus, ['queued', 'uploading']),
          ),
        )
        .all()
        .map((row) => row.id),
    // Playlists sincronizadas que contêm a faixa (pra reenviar o manifesto
    // quando ela sai da biblioteca)
    listSyncedPlaylistIdsWithTrack: (trackId: number): Array<number> =>
      database
        .selectDistinct({ id: playlists.id })
        .from(playlistTracks)
        .innerJoin(playlists, eq(playlists.id, playlistTracks.playlistId))
        .where(
          and(
            eq(playlistTracks.trackId, trackId),
            isNotNull(playlists.cloudId),
          ),
        )
        .all()
        .map((row) => row.id),

    // ---------- remoções pendentes ----------
    addPendingDelete: (
      kind: PendingDeleteKind,
      remoteId: string,
      now: number,
    ) => {
      database
        .insert(cloudPendingDeletes)
        .values({ kind, remoteId, createdAt: now })
        .onConflictDoNothing()
        .run()
    },
    removePendingDelete: (kind: PendingDeleteKind, remoteId: string) => {
      database
        .delete(cloudPendingDeletes)
        .where(
          and(
            eq(cloudPendingDeletes.kind, kind),
            eq(cloudPendingDeletes.remoteId, remoteId),
          ),
        )
        .run()
    },
    listPendingDeletes: (): Array<{
      kind: PendingDeleteKind
      remoteId: string
    }> =>
      database
        .select({
          kind: cloudPendingDeletes.kind,
          remoteId: cloudPendingDeletes.remoteId,
        })
        .from(cloudPendingDeletes)
        .orderBy(asc(cloudPendingDeletes.createdAt))
        .all() as Array<{ kind: PendingDeleteKind; remoteId: string }>,

    // Pro reset com "remover da nuvem": tudo que este computador mandou
    listUploadedTrackHashes: (): Array<string> =>
      database
        .select({ hash: tracks.contentHash })
        .from(tracks)
        .where(
          and(isNotNull(tracks.cloudStatus), isNotNull(tracks.contentHash)),
        )
        .all()
        .map((row) => row.hash as string),
    listPlaylistCloudIds: (): Array<string> =>
      database
        .select({ cloudId: playlists.cloudId })
        .from(playlists)
        .where(isNotNull(playlists.cloudId))
        .all()
        .map((row) => row.cloudId as string),

    // Ao desconectar (outra conta, outra API): nada do estado local vale mais,
    // nem as remoções pendentes. No reset, as remoções ficam (keepPendingDeletes)
    clearCloudState: ({
      keepPendingDeletes = false,
    }: {
      keepPendingDeletes?: boolean
    } = {}) => {
      database.update(tracks).set({ cloudStatus: null, cloudError: null }).run()
      database
        .update(playlists)
        .set({ cloudId: null, cloudStatus: null, cloudError: null })
        .run()
      database.delete(cloudPins).run()
      if (!keepPendingDeletes) {
        database.delete(cloudPendingDeletes).run()
      }
    },
  }
}

export type CloudRepository = ReturnType<typeof createCloudRepository>
