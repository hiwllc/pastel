import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { AppDatabase } from '../database'
import { tracks } from '../database/schema'

export type LocalActivity = {
  id: number
  contentHash: string
  likedAt: number | null
  likedChangedAt: number | null
  lastPlayedAt: number | null
}

const COLUMNS = {
  id: tracks.id,
  contentHash: tracks.contentHash,
  likedAt: tracks.likedAt,
  likedChangedAt: tracks.likedChangedAt,
  lastPlayedAt: tracks.lastPlayedAt,
}

// Drizzle das curtidas e do histórico que vão e voltam da nuvem
export function createActivityRepository(database: AppDatabase) {
  return {
    // Só faixas que já estão na nuvem: as outras levam a curtida no envio
    listDirty: (limit: number): Array<LocalActivity> =>
      database
        .select(COLUMNS)
        .from(tracks)
        .where(
          and(
            eq(tracks.activityDirty, true),
            eq(tracks.cloudStatus, 'synced'),
            isNotNull(tracks.contentHash),
          ),
        )
        .limit(limit)
        .all() as Array<LocalActivity>,

    // Só limpa se nada mudou desde a leitura: uma curtida feita durante o
    // envio continua pendente (IS compara NULL com NULL)
    markClean: (sent: Array<LocalActivity>) => {
      for (const row of sent) {
        database
          .update(tracks)
          .set({ activityDirty: false })
          .where(
            and(
              eq(tracks.id, row.id),
              sql`${tracks.likedChangedAt} IS ${row.likedChangedAt}`,
              sql`${tracks.lastPlayedAt} IS ${row.lastPlayedAt}`,
            ),
          )
          .run()
      }
    },

    // Pode haver mais de uma: arquivos idênticos têm o mesmo hash
    findByHashes: (hashes: Array<string>): Array<LocalActivity> =>
      database
        .select(COLUMNS)
        .from(tracks)
        .where(inArray(tracks.contentHash, hashes))
        .all() as Array<LocalActivity>,

    applyRemote: (
      id: number,
      values: {
        likedAt?: number | null
        likedChangedAt?: number
        lastPlayedAt?: number
      },
    ) => {
      database.update(tracks).set(values).where(eq(tracks.id, id)).run()
    },
  }
}

export type ActivityRepository = ReturnType<typeof createActivityRepository>
