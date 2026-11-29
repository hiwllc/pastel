const PLAYLIST_COLOR_PALETTE = [
  'bg-accent-pink/30',
  'bg-accent-green-text/30',
  'bg-pastel-300',
  'bg-pastel-500/30',
  'bg-accent-pink/20',
  'bg-accent-green-bg',
  'bg-pastel-600/20',
  'bg-pastel-400/30',
]

function hashToIndex(value: number, length: number): number {
  let hash = value
  hash = ((hash >> 16) ^ hash) * 0x45d9f3b
  hash = ((hash >> 16) ^ hash) * 0x45d9f3b
  hash = (hash >> 16) ^ hash
  return Math.abs(hash) % length
}

export function getPlaylistColor(playlistId: number): string {
  return PLAYLIST_COLOR_PALETTE[
    hashToIndex(playlistId, PLAYLIST_COLOR_PALETTE.length)
  ]
}
