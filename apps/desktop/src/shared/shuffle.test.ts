import { describe, expect, it } from 'vitest'
import { shuffledFrom } from './shuffle'

describe('shuffledFrom', () => {
  it('começa pela faixa escolhida e tem todas as faixas, sem repetir', () => {
    const list = [1, 2, 3, 4, 5]
    for (const start of [0, 2, 4]) {
      const order = shuffledFrom(list, start)
      expect(order[0]).toBe(list[start])
      expect([...order].sort()).toEqual(list)
    }
  })

  it('embaralha de verdade o resto da fila', () => {
    // random sempre 0: Fisher-Yates troca cada posição com a primeira
    expect(shuffledFrom([1, 2, 3, 4], 0, () => 0)).toEqual([1, 3, 4, 2])
  })

  it('não mexe na lista original e aguenta índice inválido', () => {
    const list = [1, 2, 3]
    shuffledFrom(list, 1)
    expect(list).toEqual([1, 2, 3])
    expect(shuffledFrom(list, 9)).toEqual([1, 2, 3])
  })
})
