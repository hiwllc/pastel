// @todo precisa corrigir o tipo de playlist
export type TrackItem = {
  title: string
  playlist: { color: string }
  artist: string
  url: string
  duration?: number
}

export const MOCK_LATEST: Array<TrackItem> = [
  {
    title: 'Walk The Line',
    duration: 149000,
    url: '<cuid>',
    playlist: {
      color: 'bg-accent-pink/30',
    },
    artist: 'WLLC',
  },
  {
    title: 'Pieces Of Me',
    duration: 149000,
    url: '<cuid>',
    playlist: {
      color: 'bg-accent-pink/30',
    },
    artist: 'WLLC',
  },
]
