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
  // Por que a faixa está (ou vai) pra nuvem; ela só sai quando não sobra
  // nenhum motivo. manual = "Enviar pra nuvem" no menu da faixa
  manual: boolean
  playlistIds: Array<number>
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

export type CloudPlaylistProgress = {
  // Faixas da playlist local, e quantas já estão na nuvem / falharam
  total: number
  synced: number
  failed: number
}

// Estado de uma playlist sincronizada: o do "manifesto" (nome + ordem das
// faixas) e o progresso das faixas dela
export type CloudPlaylistStatus = {
  playlistId: number
  status: CloudSyncStatus | null
  error: string | null
  progress: CloudPlaylistProgress
}

export type CloudPlaylistSummary = 'synced' | 'syncing' | 'error'

// Um estado só pra exibir (ícone/texto), juntando manifesto e faixas
export function summarizePlaylistCloud(
  status: CloudPlaylistStatus,
): CloudPlaylistSummary {
  if (status.status === 'error' || status.progress.failed > 0) {
    return 'error'
  }
  if (
    status.status !== 'synced' ||
    status.progress.synced < status.progress.total
  ) {
    return 'syncing'
  }
  return 'synced'
}

export type CloudPairingCodeResult =
  | {
      ok: true
      // 8 caracteres; mostrado como "XXXX XXXX"
      code: string
      expiresAt: number
      // Conteúdo do QR Code; null quando a API não sabe o endereço do app
      pairUrl: string | null
    }
  | { ok: false; error: string }

export type CloudDevice = {
  id: string
  name: string
  createdAt: number
  lastSeenAt: number | null
  // Este computador
  current: boolean
}
