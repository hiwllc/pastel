const STORAGE_KEY = 'pastelplay:last-track'

type StoredLastTrack = {
  trackId: number
  currentTime: number
}

export function saveLastTrack(state: StoredLastTrack): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // best-effort — localStorage can throw (quota, private browsing, etc.)
  }
}

export function loadLastTrack(): StoredLastTrack | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)

    if (!raw) {
      return null
    }

    const parsed = JSON.parse(raw)

    if (
      typeof parsed?.trackId === 'number' &&
      typeof parsed?.currentTime === 'number'
    ) {
      return parsed
    }

    return null
  } catch {
    return null
  }
}
