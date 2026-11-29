import { CloudArrowUp, CloudCheck, CloudSlash } from 'phosphor-react'
import type { CloudTrackStatus } from '../../../shared/cloud'
import { cn } from '../../../shared/utils'
import { usePlaylists } from '../playlist-context'
import { Tooltip } from './tooltip'

const STAGE_LABEL = {
  preparing: 'Preparando envio…',
  compressing: 'Comprimindo…',
  uploading: 'Enviando pra nuvem…',
} as const

// Ícone de status de envio na linha da faixa; nada quando a faixa não está
// (nem vai estar) na nuvem
export function CloudStatusIcon({
  status,
}: {
  status: CloudTrackStatus | null
}) {
  const { playlists } = usePlaylists()

  if (!status?.status) {
    return null
  }

  const stateLabel =
    status.status === 'synced'
      ? 'Na nuvem'
      : status.status === 'error'
        ? `Erro no envio: ${status.error ?? 'desconhecido'}`
        : status.status === 'queued'
          ? 'Na fila pra nuvem'
          : STAGE_LABEL[status.stage ?? 'uploading']

  // Por que está na nuvem: ajuda a entender por que "Remover" pede pra tirar
  // da playlist
  const holders = playlists
    .filter((playlist) => status.playlistIds.includes(playlist.id))
    .map((playlist) => `“${playlist.name}”`)
  const reasons = [
    ...(status.manual ? ['envio manual'] : []),
    ...(holders.length === 1
      ? [`pela playlist ${holders[0]}`]
      : holders.length > 1
        ? [`pelas playlists ${holders.join(', ')}`]
        : []),
  ]
  const label =
    reasons.length > 0 && status.status !== 'error'
      ? `${stateLabel} · ${reasons.join(' e ')}`
      : stateLabel

  const Icon =
    status.status === 'synced'
      ? CloudCheck
      : status.status === 'error'
        ? CloudSlash
        : CloudArrowUp

  return (
    <Tooltip label={label}>
      <span
        role="img"
        aria-label={label}
        className={cn('flex text-pastel-400', {
          'text-accent-pink-text': status.status === 'error',
          'animate-pulse': status.status === 'uploading',
          'opacity-60': status.status === 'queued',
        })}
      >
        <Icon size={16} />
      </span>
    </Tooltip>
  )
}
