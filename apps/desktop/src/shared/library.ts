export type LibraryTrack = {
  id: number
  path: string
  title: string
  artist: string
  album: string | null
  genre: string | null
  likedAt: number | null
  lastPlayedAt: number | null
  coverUrl: string | null
  coverMimeType: string | null
  duration: number | null
  format: string
  fileSize: number
  modifiedAt: number
  createdAt: number
  updatedAt: number
}

export type LibraryListParams = {
  limit: number
  offset: number
  search?: string
  onlyLiked?: boolean
  genre?: string
}

export type LibraryGenre = {
  name: string
  count: number
}

export type LibraryRecommendParams = {
  // Faixas que guiam a recomendação (as últimas tocadas na sessão)
  seedTrackIds: Array<number>
  // Faixas que não podem ser recomendadas (já tocadas na sessão, fila atual)
  excludeTrackIds: Array<number>
}

export type LibraryListResult = {
  tracks: Array<LibraryTrack>
  total: number
}

export type LibraryScanResult = {
  directory: string | null
  discovered: number
  indexed: number
  failed: number
  failedPaths: Array<string>
  cancelled: boolean
}

export type LibraryScanProgress = {
  directory: string
  discovered: number
  processed: number
  currentPath: string
}

export type LibraryResetResult = {
  confirmed: boolean
  deleted: number
}

export type LibraryToggleLikedResult = {
  likedAt: number | null
}

// Curtidas e reproduções que chegaram de outro aparelho (push do main)
export type LibraryActivityChange = {
  likes: Array<{ id: number; likedAt: number | null }>
  playsChanged: boolean
}
