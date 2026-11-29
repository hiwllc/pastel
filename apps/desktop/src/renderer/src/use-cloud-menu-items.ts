import { useCallback } from 'react'
import type { CloudTrackStatus } from '../../shared/cloud'
import { useCloud } from './cloud-context'
import type { DropdownMenuItem } from './components/dropdown-menu'
import { usePlaylists } from './playlist-context'

type Options = {
  // A página da playlist passa o próprio handler, pra atualizar a lista
  // local dela quando a faixa sai da playlist aberta
  onRemoveFromPlaylist?: (playlistId: number, trackId: number) => void
}

/**
 * Itens de nuvem do menu de uma faixa, conforme o status de envio e os
 * motivos de ela estar na nuvem. Vazio enquanto o app não está conectado (o
 * menu fica como era).
 *
 * Uma faixa só sai da nuvem quando não sobra nenhum motivo. Se uma playlist
 * sincronizada a segura, "Remover da nuvem" vira um submenu que mostra isso e
 * oferece o que de fato a tira de lá (sair da playlist), em vez de um clique
 * que não muda nada.
 */
export function useCloudMenuItems({ onRemoveFromPlaylist }: Options = {}) {
  const { connection, getStatus, enqueueTrack, removeTrack } = useCloud()
  const { playlists, removeTrackFromPlaylist } = usePlaylists()

  const buildRemoval = useCallback(
    (trackId: number, cloud: CloudTrackStatus): DropdownMenuItem => {
      const isPending =
        cloud.status === 'queued' || cloud.status === 'uploading'
      const label = isPending ? 'Cancelar envio pra nuvem' : 'Remover da nuvem'
      const holders = playlists.filter((playlist) =>
        cloud.playlistIds.includes(playlist.id),
      )

      if (holders.length === 0) {
        return {
          key: 'cloud-remove',
          label,
          ...(isPending
            ? {}
            : {
                confirmLabel: 'Confirmar remoção da nuvem?',
                destructive: true,
              }),
          onSelect: () => void removeTrack(trackId),
        }
      }

      const items: Array<DropdownMenuItem> = holders.map((playlist) => ({
        key: `cloud-playlist-${playlist.id}`,
        label: `Tirar da playlist “${playlist.name}”`,
        confirmLabel: 'Confirmar? Sai da playlist',
        destructive: true,
        onSelect: () => {
          if (onRemoveFromPlaylist) {
            onRemoveFromPlaylist(playlist.id, trackId)
          } else {
            void removeTrackFromPlaylist(playlist.id, trackId)
          }
        },
      }))

      if (cloud.manual) {
        items.unshift({
          key: 'cloud-manual',
          label: 'Desfazer só o envio manual',
          onSelect: () => void removeTrack(trackId),
        })
      }

      return {
        key: 'cloud-remove',
        label: `${label} (na nuvem pela playlist)`,
        items,
      }
    },
    [playlists, removeTrack, removeTrackFromPlaylist, onRemoveFromPlaylist],
  )

  return useCallback(
    (trackId: number): Array<DropdownMenuItem> => {
      if (!connection) {
        return []
      }

      const cloud = getStatus(trackId)

      if (!cloud?.status) {
        return [
          {
            key: 'cloud-upload',
            label: 'Enviar pra nuvem',
            onSelect: () => void enqueueTrack(trackId),
          },
        ]
      }

      if (cloud.status === 'error') {
        return [
          {
            key: 'cloud-retry',
            label: 'Tentar enviar de novo',
            onSelect: () => void enqueueTrack(trackId),
          },
          buildRemoval(trackId, cloud),
        ]
      }

      return [buildRemoval(trackId, cloud)]
    },
    [connection, getStatus, enqueueTrack, buildRemoval],
  )
}
