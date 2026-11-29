import { CloudArrowUp, CloudCheck, CloudSlash } from 'phosphor-react'
import type { CloudPlaylistStatus } from '../../../shared/cloud'
import type { LibraryTrack } from '../../../shared/library'
import { useCloud } from '../cloud-context'

type Props = {
  status: CloudPlaylistStatus
  tracks: Array<LibraryTrack>
}

// Linha de status de uma playlist sincronizada: manifesto + quantas faixas já
// estão na nuvem
export function PlaylistCloudStatus({ status, tracks }: Props) {
  const { getStatus } = useCloud()
  const synced = tracks.filter(
    (track) => getStatus(track.id)?.status === 'synced',
  ).length
  const failed = tracks.filter(
    (track) => getStatus(track.id)?.status === 'error',
  ).length
  const isDone = status.status === 'synced' && synced === tracks.length

  if (status.status === 'error') {
    return (
      <p className="flex items-center gap-1.5 text-xs text-accent-pink-text">
        <CloudSlash size={14} className="shrink-0" />
        Erro ao sincronizar: {status.error ?? 'desconhecido'}
      </p>
    )
  }

  const Icon = isDone ? CloudCheck : CloudArrowUp

  return (
    <p className="flex items-center gap-1.5 text-xs text-pastel-500">
      <Icon size={14} className="shrink-0" />
      {isDone
        ? 'Sincronizada com a nuvem'
        : `Sincronizando: ${synced} de ${tracks.length} na nuvem`}
      {failed > 0 ? (
        <span className="text-accent-pink-text"> · {failed} com erro</span>
      ) : null}
    </p>
  )
}
