import { describe, expect, it, vi } from 'vitest'
import { createStreamUrlCache, nextIndex, previousTarget } from './queue'

describe('fila', () => {
  it('próxima para no fim', () => {
    expect(nextIndex(0, 3)).toBe(1)
    expect(nextIndex(2, 3)).toBeNull()
  })

  it('anterior volta pro começo depois de 3 s ou na primeira faixa', () => {
    expect(previousTarget(2, 10)).toEqual({ kind: 'restart' })
    expect(previousTarget(0, 1)).toEqual({ kind: 'restart' })
    expect(previousTarget(2, 1)).toEqual({ kind: 'track', index: 1 })
  })
})

describe('cache de URL de streaming', () => {
  it('reaproveita a URL válida, renova perto de expirar e força quando pedido', async () => {
    let clock = 0
    const fetchUrl = vi.fn(async () => ({
      url: `u${fetchUrl.mock.calls.length}`,
      expiresAt: clock + 6 * 60 * 60 * 1000,
    }))
    const cache = createStreamUrlCache({ fetchUrl, now: () => clock })

    expect(cache.peek('t')).toBeNull()
    expect(await cache.get('t')).toBe('u1')
    expect(cache.peek('t')).toBe('u1')
    expect(await cache.get('t')).toBe('u1')

    clock = 6 * 60 * 60 * 1000 - 10 * 60 * 1000
    expect(cache.peek('t')).toBeNull()
    expect(await cache.get('t')).toBe('u2')

    expect(await cache.get('t', { force: true })).toBe('u3')
  })
})
