import { beforeEach, describe, expect, it } from 'vitest'
import { clearSession, loadSession, saveSession } from './session'

const session = {
  apiUrl: 'https://api.test',
  token: 'tok',
  deviceId: 'dev1',
  deviceName: 'iPhone',
}

describe('sessão', () => {
  beforeEach(() => localStorage.clear())

  it('guarda, lê e apaga', () => {
    expect(loadSession()).toBeNull()
    saveSession(session)
    expect(loadSession()).toEqual(session)
    clearSession()
    expect(loadSession()).toBeNull()
  })

  it('trata conteúdo corrompido ou incompleto como sem sessão', () => {
    localStorage.setItem('pastel:session', '{nope')
    expect(loadSession()).toBeNull()
    localStorage.setItem('pastel:session', JSON.stringify({ apiUrl: 'x' }))
    expect(loadSession()).toBeNull()
  })
})
