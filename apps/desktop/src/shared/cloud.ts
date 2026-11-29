// Tipos do envio pra nuvem compartilhados entre main e renderer do desktop.
// O contrato com a API em si fica em @pastel/shared.

export type CloudSyncStatus = 'queued' | 'uploading' | 'synced' | 'error'

export type CloudUploadStage = 'preparing' | 'compressing' | 'uploading'

export type CloudTrackStatus = {
  trackId: number
  // null = a faixa saiu da nuvem
  status: CloudSyncStatus | null
  stage: CloudUploadStage | null
  error: string | null
}

// Dados públicos da conexão; o token do dispositivo nunca sai do processo main
export type CloudConnection = {
  apiUrl: string
  deviceId: string
  deviceName: string
}

export type CloudConnectParams = {
  apiUrl: string
  deviceName: string
} & (
  | { mode: 'bootstrap'; bootstrapToken: string }
  | { mode: 'pairing'; pairingCode: string }
)

export type CloudConnectResult =
  | { ok: true; connection: CloudConnection }
  | { ok: false; error: string }

// Estado do "manifesto" da playlist na nuvem (nome + ordem das faixas). O
// envio das faixas em si tem o status de cada faixa
export type CloudPlaylistStatus = {
  playlistId: number
  status: CloudSyncStatus | null
  error: string | null
}
