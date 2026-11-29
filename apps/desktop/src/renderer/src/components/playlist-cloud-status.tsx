import { CloudArrowUp, CloudCheck, CloudSlash } from 'phosphor-react'
import {
  type CloudPlaylistStatus,
  summarizePlaylistCloud,
} from '../../../shared/cloud'
import { cn } from '../../../shared/utils'
import { Tooltip } from './tooltip'

const ICONS = {
  synced: CloudCheck,
  syncing: CloudArrowUp,
  error: CloudSlash,
} as const

function describe(status: CloudPlaylistStatus): string {
  const { total, synced, failed } = status.progress

  if (status.status === 'error') {
    return `Erro ao sincronizar: ${status.error ?? 'desconhecido'}`
  }
  if (failed > 0) {
    return `${failed} ${failed === 1 ? 'música com erro' : 'músicas com erro'} no envio`
  }
  if (summarizePlaylistCloud(status) === 'syncing') {
    return `Sincronizando: ${synced} de ${total} na nuvem`
  }
  return 'Sincronizada com a nuvem'
}

// Linha de status abaixo do nome, na página da playlist
export function PlaylistCloudStatus({
  status,
}: {
  status: CloudPlaylistStatus
}) {
  const summary = summarizePlaylistCloud(status)
  const Icon = ICONS[summary]

  return (
    <p
      className={cn('flex items-center gap-1.5 text-xs text-pastel-500', {
        'text-accent-pink-text': summary === 'error',
      })}
    >
      <Icon size={14} className="shrink-0" />
      {describe(status)}
    </p>
  )
}

// Ícone compacto com tooltip (sidebar, cards de playlist)
export function PlaylistCloudIcon({
  status,
  size = 12,
  className,
}: {
  status: CloudPlaylistStatus
  size?: number
  className?: string
}) {
  const summary = summarizePlaylistCloud(status)
  const Icon = ICONS[summary]
  const label = describe(status)

  return (
    <Tooltip label={label} className={className}>
      <span
        role="img"
        aria-label={label}
        className={cn('flex', {
          'text-accent-pink-text': summary === 'error',
          'animate-pulse': summary === 'syncing',
        })}
      >
        <Icon size={size} />
      </span>
    </Tooltip>
  )
}

// Selo no canto do card colorido da playlist (Home, página de Playlists)
export function CardCloudBadge({
  status,
}: {
  status: CloudPlaylistStatus | null
}) {
  if (!status) {
    return null
  }

  return (
    <span className="absolute top-2.5 right-2.5 flex rounded-full bg-pastel-50/80 p-1.5 text-pastel-600">
      <PlaylistCloudIcon status={status} size={14} />
    </span>
  )
}
