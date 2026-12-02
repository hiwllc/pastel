import { describe, expect, it } from 'vitest'
import { isIos, parsePairingCode, shouldInstallFirst } from './platform'

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'
const noStandalone = () => ({ matches: false })
const standalone = () => ({ matches: true })

describe('plataforma', () => {
  it('reconhece o código colado, e só ele', () => {
    expect(parsePairingCode(' k7mp 2xqa\n')).toBe('K7MP2XQA')
    expect(parsePairingCode('https://exemplo.com')).toBeNull()
    expect(parsePairingCode('')).toBeNull()
  })

  it('reconhece iPhone e iPad (que se apresenta como Mac com toque)', () => {
    expect(isIos({ userAgent: iphone })).toBe(true)
    expect(
      isIos({
        userAgent: 'Mozilla/5.0 (Macintosh)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe(true)
    expect(
      isIos({
        userAgent: 'Mozilla/5.0 (Macintosh)',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      }),
    ).toBe(false)
    expect(isIos({ userAgent: 'Mozilla/5.0 (Linux; Android 15)' })).toBe(false)
  })

  it('pede pra instalar antes só no iPhone fora do app instalado', () => {
    expect(shouldInstallFirst({ userAgent: iphone }, noStandalone)).toBe(true)
    expect(shouldInstallFirst({ userAgent: iphone }, standalone)).toBe(false)
    expect(
      shouldInstallFirst({ userAgent: iphone, standalone: true }, noStandalone),
    ).toBe(false)
    expect(
      shouldInstallFirst(
        { userAgent: 'Mozilla/5.0 (Linux; Android 15)' },
        noStandalone,
      ),
    ).toBe(false)
  })
})
