import { describe, expect, it } from 'vitest'
import { isNewerVersion } from './version'

describe('isNewerVersion', () => {
  it.each([
    ['0.1.0-beta.9', '0.1.0-beta.8'],
    ['0.1.0-beta.10', '0.1.0-beta.9'],
    ['0.1.0', '0.1.0-beta.10'],
    ['0.2.0-beta.1', '0.1.0'],
    ['0.10.0', '0.9.9'],
    ['1.0.0', '0.99.0'],
    ['0.1.0-beta.1', '0.1.0-beta'],
    ['0.1.0-rc.1', '0.1.0-beta.9'],
  ])('%s é mais nova que %s', (newer, older) => {
    expect(isNewerVersion(newer, older)).toBe(true)
    expect(isNewerVersion(older, newer)).toBe(false)
  })

  it('a mesma versão não é mais nova', () => {
    expect(isNewerVersion('0.1.0-beta.8', '0.1.0-beta.8')).toBe(false)
    expect(isNewerVersion('0.1.0', '0.1.0')).toBe(false)
  })

  it('ignora o que não é versão', () => {
    expect(isNewerVersion('nightly', '0.1.0')).toBe(false)
    expect(isNewerVersion('', '0.1.0')).toBe(false)
  })
})
