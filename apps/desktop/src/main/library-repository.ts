import { and, asc, count, desc, eq, isNotNull, like, or } from 'drizzle-orm'
import { buildCoverUrl } from '../shared/cover'
import type {
  LibraryGenre,
  LibraryListParams,
  LibraryListResult,
  LibraryToggleLikedResult,
  LibraryTrack,
} from '../shared/library'
import type { AppDatabase } from './database'
import { trackCovers, tracks } from './database/schema'
import { countGenres, GENRE_SEPARATOR } from './genre'
import type { RecommendationCandidate } from './recommendation'

export type TrackUpsert = Omit<
  LibraryTrack,
  'id' | 'createdAt' | 'updatedAt' | 'coverUrl' | 'likedAt' | 'lastPlayedAt'
> & {
  coverData: Buffer | null
}

const TRACK_COLUMNS_WITHOUT_COVER_DATA = {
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
}

export type LibraryRepository = {
  list: (params: LibraryListParams) => LibraryListResult
  findById: (id: number) => { path: string } | undefined
  findTrackById: (id: number) => LibraryTrack | undefined
  findCoverById: (
    id: number,
  ) => { coverData: Buffer | null; coverMimeType: string | null } | undefined
  findThumbnailById: (id: number) => Buffer | undefined
  saveThumbnail: (id: number, thumbnail: Buffer) => void
  upsert: (track: TrackUpsert) => void
  deleteById: (id: number) => number
  deleteAll: () => number
  toggleLiked: (id: number) => LibraryToggleLikedResult
  recordPlay: (id: number) => void
  listRecentlyPlayed: (limit: number) => Array<LibraryTrack>
  listGenres: () => Array<LibraryGenre>
  // Pro rescan saber quais arquivos mudaram desde a última leitura
  listFileStates: () => Array<
    Pick<LibraryTrack, 'path' | 'fileSize' | 'modifiedAt'>
  >
  listRecommendationCandidates: () => Array<RecommendationCandidate>
}

// Bate com um gênero inteiro dentro da coluna (que guarda vários separados por
// "; "), sem pegar substring: "House" não casa com "Bass House". LIKE sem curinga
// faz a comparação exata sem diferenciar maiúsculas (ASCII), igual countGenres
function matchesGenre(genre: string) {
  const separator = GENRE_SEPARATOR

  return or(
    like(tracks.genre, genre),
    like(tracks.genre, `${genre}${separator.trimEnd()}%`),
    like(tracks.genre, `%${separator}${genre}`),
    like(tracks.genre, `%${separator}${genre}${separator.trimEnd()}%`),
  )
}

export function createLibraryRepository(
  database: AppDatabase,
): LibraryRepository {
  return {
    list: ({ limit, offset, search, onlyLiked, genre }) => {
      const conditions = [
        search
          ? or(
              like(tracks.title, `%${search}%`),
              like(tracks.artist, `%${search}%`),
            )
          : undefined,
        onlyLiked ? isNotNull(tracks.likedAt) : undefined,
        genre ? matchesGenre(genre) : undefined,
      ].filter((condition) => condition !== undefined)
      const whereCondition =
        conditions.length > 0 ? and(...conditions) : undefined

      const rows = database
        .select(TRACK_COLUMNS_WITHOUT_COVER_DATA)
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
        tracks: rows.map((track) => ({
          ...track,
          coverUrl: track.coverMimeType ? buildCoverUrl(track.id) : null,
        })),
      }
    },
    findById: (id) =>
      database
        .select({ path: tracks.path })
        .from(tracks)
        .where(eq(tracks.id, id))
        .get(),
    findTrackById: (id) => {
      const row = database
        .select(TRACK_COLUMNS_WITHOUT_COVER_DATA)
        .from(tracks)
        .where(eq(tracks.id, id))
        .get()

      if (!row) {
        return undefined
      }

      return {
        ...row,
        coverUrl: row.coverMimeType ? buildCoverUrl(row.id) : null,
      }
    },
    findCoverById: (id) =>
      database
        .select({
          coverData: trackCovers.data,
          coverMimeType: tracks.coverMimeType,
        })
        .from(tracks)
        .leftJoin(trackCovers, eq(trackCovers.trackId, tracks.id))
        .where(eq(tracks.id, id))
        .get(),
    findThumbnailById: (id) =>
      database
        .select({ thumbnail: trackCovers.thumbnail })
        .from(trackCovers)
        .where(eq(trackCovers.trackId, id))
        .get()?.thumbnail ?? undefined,
    saveThumbnail: (id, thumbnail) => {
      database
        .update(trackCovers)
        .set({ thumbnail })
        .where(eq(trackCovers.trackId, id))
        .run()
    },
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
      const now = Date.now()
      const likedAt = row?.likedAt ? null : now

      database
        .update(tracks)
        .set({
          likedAt,
          likedChangedAt: now,
          activityDirty: true,
          updatedAt: now,
        })
        .where(eq(tracks.id, id))
        .run()

      return { likedAt }
    },
    recordPlay: (id) => {
      database
        .update(tracks)
        .set({ lastPlayedAt: Date.now(), activityDirty: true })
        .where(eq(tracks.id, id))
        .run()
    },
    listRecentlyPlayed: (limit) => {
      const rows = database
        .select(TRACK_COLUMNS_WITHOUT_COVER_DATA)
        .from(tracks)
        .where(isNotNull(tracks.lastPlayedAt))
        .orderBy(desc(tracks.lastPlayedAt))
        .limit(limit)
        .all()

      return rows.map((track) => ({
        ...track,
        coverUrl: track.coverMimeType ? buildCoverUrl(track.id) : null,
      }))
    },
    listGenres: () =>
      countGenres(
        database
          .select({ genre: tracks.genre })
          .from(tracks)
          .where(isNotNull(tracks.genre))
          .all(),
      ),
    listFileStates: () =>
      database
        .select({
          path: tracks.path,
          fileSize: tracks.fileSize,
          modifiedAt: tracks.modifiedAt,
        })
        .from(tracks)
        .all(),
    listRecommendationCandidates: () =>
      database
        .select({
          id: tracks.id,
          artist: tracks.artist,
          genre: tracks.genre,
          lastPlayedAt: tracks.lastPlayedAt,
        })
        .from(tracks)
        .all(),
    upsert: ({ coverData, ...track }) => {
      const now = Date.now()

      database.transaction((tx) => {
        const { id } = tx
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
              coverMimeType: track.coverMimeType,
              duration: track.duration,
              format: track.format,
              fileSize: track.fileSize,
              modifiedAt: track.modifiedAt,
              updatedAt: now,
            },
          })
          .returning({ id: tracks.id })
          .get()

        if (!coverData) {
          tx.delete(trackCovers).where(eq(trackCovers.trackId, id)).run()
          return
        }

        // A capa pode ter mudado: a miniatura é refeita quando aparecer
        tx.insert(trackCovers)
          .values({ trackId: id, data: coverData })
          .onConflictDoUpdate({
            target: trackCovers.trackId,
            set: { data: coverData, thumbnail: null },
          })
          .run()
      })
    },
  }
}
