// Contrato HTTP da API do Pastel na nuvem (apps/api). Tipos puros, sem
// dependência de runtime: o desktop (Electron), o app web e o Worker importam
// daqui pra não divergirem no formato dos dados.

// SHA-256 (hex, minúsculo) do arquivo de áudio ORIGINAL: mesma faixa = mesmo
// id em qualquer dispositivo, e um re-scan ou pasta movida não reenvia nada
export type TrackId = string

export type CloudTrack = {
  id: TrackId
  title: string
  artist: string
  album: string | null
  genre: string | null
  durationMs: number | null
  // Tamanho do áudio comprimido no storage (não do original)
  sizeBytes: number | null
  hasAudio: boolean
  hasCover: boolean
  likedAt: number | null
  // Última vez que a curtida mudou (curtir ou descurtir); null = só a do envio
  likedChangedAt: number | null
  lastPlayedAt: number | null
  updatedAt: number
  // Soft delete: a faixa continua aparecendo no sync pros outros dispositivos
  // saberem que ela foi removida
  deletedAt: number | null
}

export type TrackMetadataInput = {
  title: string
  artist: string
  album?: string | null
  genre?: string | null
  durationMs?: number | null
  likedAt?: number | null
  likedChangedAt?: number | null
  lastPlayedAt?: number | null
}

// Curtida e/ou reprodução feita num aparelho. Reenviar é inofensivo: a curtida
// só vale se `changedAt` for mais recente que a da nuvem, e a reprodução, se
// for depois da última
export type TrackActivity = {
  trackId: TrackId
  liked?: { likedAt: number | null; changedAt: number }
  lastPlayedAt?: number
}

// POST /v1/activity (responde 204). Faixas que não existem são ignoradas
export type ActivityRequest = {
  activities: Array<TrackActivity>
}

export const MAX_ACTIVITIES_PER_REQUEST = 100

export type TrackListResponse = {
  tracks: Array<CloudTrack>
  // Passar de volta como `updatedSince` no próximo pedido de sync
  serverTime: number
}

// UUID gerado no cliente (o desktop cria e guarda ao ligar a sincronização)
export type PlaylistId = string

export type CloudPlaylist = {
  id: PlaylistId
  name: string
  // Na ordem da playlist. Pode citar faixas ainda sem áudio (envio em
  // andamento): quem toca mostra só as que têm `hasAudio`
  trackIds: Array<TrackId>
  createdAt: number
  updatedAt: number
  deletedAt: number | null
}

// PUT substitui a playlist inteira (nome + faixas na ordem)
export type PlaylistInput = {
  name: string
  trackIds: Array<TrackId>
}

export type PlaylistListResponse = {
  playlists: Array<CloudPlaylist>
  serverTime: number
}

export const MAX_PLAYLIST_TRACKS = 5000

export type UploadKind = 'audio' | 'cover'

export type UploadUrlRequest = {
  kind: UploadKind
  contentType: string
  sizeBytes: number
}

export type UploadCompleteRequest = {
  kind: UploadKind
}

export type SignedUrl = {
  url: string
  method: 'GET' | 'PUT'
  expiresAt: number
  // Headers que o cliente PRECISA mandar junto (fazem parte da assinatura)
  headers: Record<string, string>
}

export type Device = {
  id: string
  name: string
  createdAt: number
  lastSeenAt: number | null
  // true no dispositivo que fez a requisição
  current: boolean
}

export type DeviceListResponse = {
  devices: Array<Device>
}

export type DeviceTokenResponse = {
  device: Device
  // Mostrado uma única vez: o servidor guarda só o hash
  token: string
}

export type BootstrapRequest = {
  deviceName: string
}

export type PairingCodeResponse = {
  code: string
  expiresAt: number
  // Link pro QR Code (abre o app do celular com o código); null quando a API
  // não sabe o endereço do app (WEB_APP_URL vazio)
  pairUrl: string | null
}

export type PairingClaimRequest = {
  code: string
  deviceName: string
}

export type ApiErrorCode =
  | 'unauthorized'
  | 'not_found'
  | 'invalid_request'
  | 'upload_missing'
  | 'too_large'
  | 'unsupported_media_type'
  | 'internal'

export type ApiError = {
  error: {
    code: ApiErrorCode
    message: string
  }
}

export const AUDIO_CONTENT_TYPES = [
  'audio/mp4',
  'audio/aac',
  'audio/mpeg',
] as const
export const COVER_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const

// AAC 192 kbps dá ~1,4 MB/min: 100 MB cobre mixes de mais de uma hora
export const MAX_AUDIO_BYTES = 100 * 1024 * 1024
export const MAX_COVER_BYTES = 2 * 1024 * 1024
