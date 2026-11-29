import { useCallback } from 'react'
import { useCloud } from './cloud-context'
import type { DropdownMenuItem } from './components/dropdown-menu'

/**
 * Itens de nuvem do menu de uma faixa, conforme o status de envio. Vazio
 * enquanto o app não está conectado à nuvem (o menu fica como era).
 */
export function useCloudMenuItems() {
  const { connection, getStatus, enqueueTrack, removeTrack } = useCloud()

  return useCallback(
    (trackId: number): Array<DropdownMenuItem> => {
      if (!connection) {
        return []
      }

      const status = getStatus(trackId)?.status ?? null

      if (status === 'queued' || status === 'uploading') {
        return [
          {
            key: 'cloud-cancel',
            label: 'Cancelar envio pra nuvem',
            onSelect: () => void removeTrack(trackId),
          },
        ]
      }

      if (status === 'synced') {
        return [
          {
            key: 'cloud-remove',
            label: 'Remover da nuvem',
            confirmLabel: 'Confirmar remoção da nuvem?',
            destructive: true,
            onSelect: () => void removeTrack(trackId),
          },
        ]
      }

      if (status === 'error') {
        return [
          {
            key: 'cloud-retry',
            label: 'Tentar enviar de novo',
            onSelect: () => void enqueueTrack(trackId),
          },
        ]
      }

      return [
        {
          key: 'cloud-upload',
          label: 'Enviar pra nuvem',
          onSelect: () => void enqueueTrack(trackId),
        },
      ]
    },
    [connection, getStatus, enqueueTrack, removeTrack],
  )
}
