const STORAGE_KEY = 'pastelplay:shuffle'

export function loadShuffle(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function saveShuffle(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0')
  } catch {
    // best-effort — sem armazenamento, vale só até fechar o app
  }
}
