import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createCoverCache } from './covers'
import { type LocalDb, openLocalDb } from './db'

let db: LocalDb
let counter = 0
beforeEach(async () => {
  counter += 1
  db = await openLocalDb(`covers-${counter}`)
})

describe('cache de capas', () => {
  it('pede uma vez, reaproveita da memória e junta pedidos simultâneos', async () => {
    const coverUrl = vi.fn(async (id: string) => ({
      url: `https://r2/${id}`,
      method: 'GET' as const,
      expiresAt: 1_000_000_000,
      headers: {},
    }))
    const cache = createCoverCache({ api: { coverUrl }, db, now: () => 0 })

    const [a, b] = await Promise.all([cache.get('t1'), cache.get('t1')])
    await cache.get('t1')

    expect(a).toBe('https://r2/t1')
    expect(b).toBe('https://r2/t1')
    expect(coverUrl).toHaveBeenCalledTimes(1)
    expect(cache.peek('t1')).toBe('https://r2/t1')
  })

  it('renova a URL perto de expirar e sobrevive a reabrir o app', async () => {
    let clock = 0
    const coverUrl = vi.fn(async () => ({
      url: `https://r2/v${coverUrl.mock.calls.length}`,
      method: 'GET' as const,
      expiresAt: clock + 24 * 60 * 60 * 1000,
      headers: {},
    }))
    await createCoverCache({ api: { coverUrl }, db, now: () => clock }).get(
      't1',
    )

    // App reaberto 1 h depois: vem do IndexedDB, sem pedir
    clock = 60 * 60 * 1000
    const reopened = createCoverCache({
      api: { coverUrl },
      db,
      now: () => clock,
    })
    expect(await reopened.get('t1')).toBe('https://r2/v1')
    expect(coverUrl).toHaveBeenCalledTimes(1)

    // Quase 24 h depois: renova
    clock = 24 * 60 * 60 * 1000 - 60_000
    const later = createCoverCache({ api: { coverUrl }, db, now: () => clock })
    expect(await later.get('t1')).toBe('https://r2/v2')
  })

  it('offline devolve a última URL conhecida', async () => {
    const coverUrl = vi
      .fn()
      .mockResolvedValueOnce({
        url: 'https://r2/old',
        method: 'GET' as const,
        expiresAt: 10,
        headers: {},
      })
      .mockRejectedValueOnce(new Error('offline'))
    await createCoverCache({ api: { coverUrl }, db, now: () => 0 }).get('t1')

    const offline = createCoverCache({ api: { coverUrl }, db, now: () => 100 })
    expect(await offline.get('t1')).toBe('https://r2/old')
  })
})
