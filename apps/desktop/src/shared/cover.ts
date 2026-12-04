export const COVER_PROTOCOL_SCHEME = 'pastel-cover'

export function buildCoverUrl(trackId: number): string {
  return `${COVER_PROTOCOL_SCHEME}://track/${trackId}`
}

// Pras listas e a barra do player, que mostram a capa com 44 px. Recebe a URL da
// capa original, que continua indo pro "Tocando agora" do sistema
export function toCoverThumbnailUrl(coverUrl: string): string {
  return `${coverUrl}?size=thumbnail`
}

export function isCoverThumbnailUrl(url: string): boolean {
  return new URL(url).searchParams.get('size') === 'thumbnail'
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
