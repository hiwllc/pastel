export type LibraryTrack = {
  id: number
  path: string
  title: string
  artist: string
  album: string | null
  duration: number | null
  format: string
  fileSize: number
  modifiedAt: number
  createdAt: number
  updatedAt: number
}

export type LibraryScanResult = {
  directory: string | null
  discovered: number
  indexed: number
  failed: number
  cancelled: boolean
}
