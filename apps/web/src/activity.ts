import {
  type CloudTrack,
  MAX_ACTIVITIES_PER_REQUEST,
  type TrackActivity,
} from '@pastel/shared'
import type { ApiClient } from './api'
import type { LocalDb } from './db'

// Curtidas e reproduções feitas neste celular. Valem na hora na cópia local e
// ficam em `pendingActivity` até a API confirmar: curtir e ouvir offline
// funciona, e tudo vai junto quando a internet volta

// O que está pendente por cima do que veio da nuvem (que ainda não sabe dele)
export function withPending(
  track: CloudTrack,
  pending: TrackActivity | undefined,
): CloudTrack {
  if (!pending) {
    return track
  }
  const { liked, lastPlayedAt } = pending
  const cloudLikedTime = track.likedChangedAt ?? track.likedAt ?? 0
  return {
    ...track,
    ...(liked && liked.changedAt > cloudLikedTime
      ? { likedAt: liked.likedAt, likedChangedAt: liked.changedAt }
      : {}),
    lastPlayedAt: Math.max(track.lastPlayedAt ?? 0, lastPlayedAt ?? 0) || null,
  }
}

// Grava e devolve a faixa atualizada (null se ela não está mais aqui)
async function record(
  db: LocalDb,
  trackId: string,
  change: (track: CloudTrack) => Omit<TrackActivity, 'trackId'>,
): Promise<CloudTrack | null> {
  const tx = db.transaction(['tracks', 'pendingActivity'], 'readwrite')
  const tracks = tx.objectStore('tracks')
  const pendingStore = tx.objectStore('pendingActivity')
  const [track, existing] = await Promise.all([
    tracks.get(trackId),
    pendingStore.get(trackId),
  ])
  if (!track) {
    await tx.done
    return null
  }
  const pending: TrackActivity = { ...existing, trackId, ...change(track) }
  const updated = withPending(track, pending)
  await Promise.all([tracks.put(updated), pendingStore.put(pending), tx.done])
  return updated
}

export const recordLikeToggle = (
  db: LocalDb,
  trackId: string,
  now = Date.now(),
) =>
  record(db, trackId, (track) => {
    // Sempre depois da última mudança conhecida, mesmo com o relógio atrasado
    const last = track.likedChangedAt ?? track.likedAt ?? 0
    const changedAt = Math.max(now, last + 1)
    return {
      liked: { likedAt: track.likedAt === null ? changedAt : null, changedAt },
    }
  })

export const recordPlay = (db: LocalDb, trackId: string, now = Date.now()) =>
  record(db, trackId, () => ({ lastPlayedAt: now }))

// Manda o que está pendente. Só sai da fila o que não mudou durante o envio
export async function flushActivity(
  api: Pick<ApiClient, 'sendActivity'>,
  db: LocalDb,
): Promise<void> {
  const pending = await db.getAll('pendingActivity')

  for (let at = 0; at < pending.length; at += MAX_ACTIVITIES_PER_REQUEST) {
    const activities = pending.slice(at, at + MAX_ACTIVITIES_PER_REQUEST)
    await api.sendActivity({ activities })

    const tx = db.transaction('pendingActivity', 'readwrite')
    for (const sent of activities) {
      const current = await tx.store.get(sent.trackId)
      if (
        current?.liked?.changedAt === sent.liked?.changedAt &&
        current?.lastPlayedAt === sent.lastPlayedAt
      ) {
        await tx.store.delete(sent.trackId)
      }
    }
    await tx.done
  }
}
