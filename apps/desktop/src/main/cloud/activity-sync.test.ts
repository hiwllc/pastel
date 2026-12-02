import type { ActivityRequest, CloudTrack } from '@pastel/shared'
import { describe, expect, it, vi } from 'vitest'
import type { ActivityRepository, LocalActivity } from './activity-repository'
import { createActivitySync } from './activity-sync'

const local = (
  id: number,
  overrides: Partial<LocalActivity> = {},
): LocalActivity => ({
  id,
  contentHash: `hash-${id}`,
  likedAt: null,
  likedChangedAt: null,
  lastPlayedAt: null,
  ...overrides,
})

const remote = (id: number, overrides: Partial<CloudTrack> = {}): CloudTrack =>
  ({
    id: `hash-${id}`,
    likedAt: null,
    likedChangedAt: null,
    lastPlayedAt: null,
    deletedAt: null,
    ...overrides,
  }) as CloudTrack

function setup(rows: Array<LocalActivity>, dirtyIds: Array<number> = []) {
  const tracks = new Map(rows.map((row) => [row.id, row]))
  const dirty = new Set(dirtyIds)
  const repository: ActivityRepository = {
    listDirty: (limit) =>
      [...tracks.values()]
        .filter((row) => dirty.has(row.id))
        .slice(0, limit)
        .map((row) => ({ ...row })),
    markClean: (sent) => {
      for (const row of sent) {
        const now = tracks.get(row.id)
        if (
          now?.likedChangedAt === row.likedChangedAt &&
          now.lastPlayedAt === row.lastPlayedAt
        ) {
          dirty.delete(row.id)
        }
      }
    },
    findByHashes: (hashes) =>
      [...tracks.values()].filter((row) => hashes.includes(row.contentHash)),
    applyRemote: (id, values) => {
      tracks.set(id, { ...(tracks.get(id) as LocalActivity), ...values })
    },
  }
  const client = {
    sendActivity: vi.fn(async (_body: ActivityRequest) => {}),
    listTracks: vi.fn(async (_since: number | null) => ({
      tracks: [] as Array<CloudTrack>,
      serverTime: 1_000_000,
    })),
  }
  const notify = vi.fn()
  const activity = createActivitySync({
    repository,
    getClient: async () => client,
    notify,
  })
  return { tracks, dirty, client, notify, activity }
}

describe('activity sync', () => {
  it('sends local changes (including an unlike) before pulling', async () => {
    const { activity, client, dirty } = setup(
      [local(1, { likedChangedAt: 50 }), local(2, { lastPlayedAt: 70 })],
      [1, 2],
    )

    await activity.sync()

    expect(client.sendActivity).toHaveBeenCalledExactlyOnceWith({
      activities: [
        { trackId: 'hash-1', liked: { likedAt: null, changedAt: 50 } },
        { trackId: 'hash-2', lastPlayedAt: 70 },
      ],
    })
    expect(client.sendActivity.mock.invocationCallOrder[0]).toBeLessThan(
      client.listTracks.mock.invocationCallOrder[0],
    )
    expect(dirty.size).toBe(0)
  })

  it('applies only what is newer in the cloud and notifies once', async () => {
    const { activity, client, tracks, notify } = setup([
      local(1),
      local(2, { likedAt: 90, likedChangedAt: 90, lastPlayedAt: 90 }),
      local(3, { likedAt: 10, likedChangedAt: 10 }),
    ])
    client.listTracks.mockResolvedValueOnce({
      serverTime: 1,
      tracks: [
        remote(1, { likedAt: 60, likedChangedAt: 60, lastPlayedAt: 61 }),
        remote(2, { likedAt: null, likedChangedAt: 80, lastPlayedAt: 80 }),
        remote(3, { likedAt: null, likedChangedAt: 20 }),
      ],
    })

    await activity.sync()

    expect(tracks.get(1)).toMatchObject({ likedAt: 60, lastPlayedAt: 61 })
    expect(tracks.get(2)).toMatchObject({ likedAt: 90, lastPlayedAt: 90 })
    expect(tracks.get(3)?.likedAt).toBeNull()
    expect(notify).toHaveBeenCalledExactlyOnceWith({
      likes: [
        { id: 1, likedAt: 60 },
        { id: 3, likedAt: null },
      ],
      playsChanged: true,
    })
  })

  it('ignores a cloud like that only came from the original upload', async () => {
    const { activity, client, tracks, notify } = setup([local(1)])
    client.listTracks.mockResolvedValueOnce({
      serverTime: 1,
      tracks: [remote(1, { likedAt: 60 })],
    })

    await activity.sync()

    expect(tracks.get(1)?.likedAt).toBeNull()
    expect(notify).not.toHaveBeenCalled()
  })

  it('keeps changes pending when the API fails and retries next time', async () => {
    const { activity, client, dirty } = setup(
      [local(1, { lastPlayedAt: 5 })],
      [1],
    )
    client.sendActivity.mockRejectedValueOnce(new Error('offline'))

    await activity.sync()
    expect([...dirty]).toEqual([1])

    await activity.sync()
    expect(dirty.size).toBe(0)
  })

  it('keeps a change made while the previous one was being sent', async () => {
    const { activity, client, tracks, dirty } = setup(
      [local(1, { lastPlayedAt: 5 })],
      [1],
    )
    client.sendActivity.mockImplementationOnce(async () => {
      tracks.set(1, local(1, { lastPlayedAt: 9 }))
    })

    await activity.sync()

    expect([...dirty]).toEqual([1])
  })

  it('pulls everything first, then incrementally with a margin; reset starts over', async () => {
    const { activity, client } = setup([])

    await activity.sync()
    await activity.sync()
    activity.reset()
    await activity.sync()

    expect(client.listTracks.mock.calls.map(([since]) => since)).toEqual([
      null,
      700_000,
      null,
    ])
  })
})
