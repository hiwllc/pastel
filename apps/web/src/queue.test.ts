import { describe, expect, it, vi } from 'vitest'
import {
  createStreamUrlCache,
  nextIndex,
  previousTarget,
  shuffledFrom,
} from './queue'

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

describe('aleatório', () => {
  it('começa pela faixa escolhida e tem todas as faixas, sem repetir', () => {
    const list = ['a', 'b', 'c', 'd', 'e']
    for (const start of [0, 2, 4]) {
      const order = shuffledFrom(list, start)
      expect(order[0]).toBe(list[start])
      expect([...order].sort()).toEqual(list)
    }
  })

  it('embaralha de verdade o resto da fila', () => {
    // random sempre 0: Fisher-Yates troca cada posição com a primeira
    expect(shuffledFrom(['a', 'b', 'c', 'd'], 0, () => 0)).toEqual([
      'a',
      'c',
      'd',
      'b',
    ])
  })

  it('não mexe na lista original e aguenta índice inválido', () => {
    const list = ['a', 'b', 'c']
    shuffledFrom(list, 1)
    expect(list).toEqual(['a', 'b', 'c'])
    expect(shuffledFrom(list, 9)).toEqual(['a', 'b', 'c'])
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
