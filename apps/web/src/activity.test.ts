import type { ActivityRequest, CloudTrack } from '@pastel/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushActivity, recordLikeToggle, recordPlay } from './activity'
import { type LocalDb, openLocalDb } from './db'
import { syncLibrary } from './sync'

const track = (overrides: Partial<CloudTrack> = {}): CloudTrack => ({
  id: 'a',
  title: 'a',
  artist: 'A',
  album: null,
  genre: null,
  durationMs: 1000,
  sizeBytes: 10,
  hasAudio: true,
  hasCover: false,
  likedAt: null,
  likedChangedAt: null,
  lastPlayedAt: null,
  updatedAt: 1,
  deletedAt: null,
  ...overrides,
})

let db: LocalDb
let counter = 0
beforeEach(async () => {
  counter += 1
  db = await openLocalDb(`activity-${counter}`)
  await db.put('tracks', track())
})

const fakeApi = (tracks: Array<CloudTrack> = []) => ({
  sendActivity: vi.fn(async (_body: ActivityRequest) => {}),
  listTracks: vi.fn(async () => ({ tracks, serverTime: 1 })),
  listPlaylists: vi.fn(async () => ({ playlists: [], serverTime: 1 })),
})

describe('curtidas e histórico do celular', () => {
  it('junta curtida e reprodução da mesma faixa num envio só', async () => {
    await recordPlay(db, 'a', 100)
    expect(await recordLikeToggle(db, 'a', 200)).toMatchObject({
      likedAt: 200,
      lastPlayedAt: 100,
    })
    const api = fakeApi()

    await flushActivity(api, db)

    expect(api.sendActivity).toHaveBeenCalledExactlyOnceWith({
      activities: [
        {
          trackId: 'a',
          liked: { likedAt: 200, changedAt: 200 },
          lastPlayedAt: 100,
        },
      ],
    })
    expect(await db.count('pendingActivity')).toBe(0)
  })

  it('descurtir vence a curtida anterior mesmo com o relógio atrasado', async () => {
    await db.put('tracks', track({ likedAt: 500, likedChangedAt: 500 }))
    expect(await recordLikeToggle(db, 'a', 300)).toMatchObject({
      likedAt: null,
      likedChangedAt: 501,
    })
  })

  it('offline: a lista da nuvem não apaga o que ainda não foi enviado', async () => {
    await recordLikeToggle(db, 'a', 200)
    const api = fakeApi([track({ title: 'novo título' })])
    api.sendActivity.mockRejectedValueOnce(new Error('falhou'))

    await syncLibrary(api, db)

    expect(await db.get('tracks', 'a')).toMatchObject({
      title: 'novo título',
      likedAt: 200,
    })
    expect(await db.count('pendingActivity')).toBe(1)
  })

  it('mudança feita durante o envio continua na fila', async () => {
    await recordLikeToggle(db, 'a', 200)
    const api = fakeApi()
    api.sendActivity.mockImplementationOnce(async () => {
      await recordLikeToggle(db, 'a', 300)
    })

    await flushActivity(api, db)

    expect(await db.get('pendingActivity', 'a')).toMatchObject({
      liked: { likedAt: null, changedAt: 300 },
    })
  })

  it('ignora faixa que não está mais no celular', async () => {
    expect(await recordPlay(db, 'sumiu', 1)).toBeNull()
    expect(await db.count('pendingActivity')).toBe(0)
  })
})
