export const MEDIA_PROTOCOL_SCHEME = 'pastel-media'

export type TrayPlayerState = {
  currentTrackTitle: string | null
  currentTrackId: number | null
  isPlaying: boolean
}

export type PlayerTrayCommand = 'togglePlay' | 'skipNext' | 'skipPrevious'

export function buildMediaUrl(trackId: number): string {
  return `${MEDIA_PROTOCOL_SCHEME}://track/${trackId}`
}

export function parseMediaUrl(url: string): number | null {
  let parsed: URL

  try {
    parsed = new URL(url)
  } catch {
    return null
  }

  if (parsed.protocol !== `${MEDIA_PROTOCOL_SCHEME}:`) {
    return null
  }

  const id = Number(parsed.pathname.replace(/^\//, ''))

  return Number.isInteger(id) ? id : null
}
