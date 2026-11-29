export const COVER_PROTOCOL_SCHEME = 'pastel-cover'

export function buildCoverUrl(trackId: number): string {
  return `${COVER_PROTOCOL_SCHEME}://track/${trackId}`
}

export function parseCoverUrl(url: string): number | null {
  let parsed: URL

  try {
    parsed = new URL(url)
  } catch {
    return null
  }

  if (parsed.protocol !== `${COVER_PROTOCOL_SCHEME}:`) {
    return null
  }

  const id = Number(parsed.pathname.replace(/^\//, ''))

  return Number.isInteger(id) ? id : null
}
