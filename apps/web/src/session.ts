// Sessão do celular: qual API e o token deste dispositivo. Fica no
// localStorage (só este navegador/app instalado enxerga). Sem sessão = tela de
// pareamento.

export type Session = {
  apiUrl: string
  token: string
  deviceId: string
  deviceName: string
}

const KEY = 'pastel:session'

export function loadSession(storage: Storage = localStorage): Session | null {
  try {
    const raw = storage.getItem(KEY)
    if (!raw) {
      return null
    }
    const value = JSON.parse(raw) as Partial<Session>
    return value.apiUrl && value.token && value.deviceId
      ? {
          apiUrl: value.apiUrl,
          token: value.token,
          deviceId: value.deviceId,
          deviceName: value.deviceName ?? '',
        }
      : null
  } catch {
    return null
  }
}

export function saveSession(session: Session, storage: Storage = localStorage) {
  storage.setItem(KEY, JSON.stringify(session))
}

export function clearSession(storage: Storage = localStorage) {
  storage.removeItem(KEY)
}
