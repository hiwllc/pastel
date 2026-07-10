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
