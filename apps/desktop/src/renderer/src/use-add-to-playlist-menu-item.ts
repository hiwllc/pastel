import { useCallback } from 'react'
import type { DropdownMenuItem } from './components/dropdown-menu'
import { usePlaylists } from './playlist-context'

type Options = {
  excludePlaylistId?: number
}

/**
 * Monta o item "Adicionar à playlist" do menu de uma faixa: o submenu traz
 * "Nova playlist..." (cria e já adiciona a faixa) seguido das playlists existentes.
 */
export function useAddToPlaylistMenuItem({ excludePlaylistId }: Options = {}) {
  const { playlists, createPlaylist, addTrackToPlaylist } = usePlaylists()

  return useCallback(
    (trackId: number): DropdownMenuItem => ({
      key: 'add-to-playlist',
      label: 'Adicionar à playlist',
      items: [
        {
          key: 'new-playlist',
          label: '+ Nova playlist...',
          input: {
            placeholder: 'Nome da playlist',
            onSubmit: async (name) => {
              const playlist = await createPlaylist(name)

              if (playlist) {
                await addTrackToPlaylist(playlist.id, trackId)
              }
            },
          },
        },
        ...playlists
          .filter((playlist) => playlist.id !== excludePlaylistId)
          .map((playlist) => ({
            key: `playlist-${playlist.id}`,
            label: playlist.name,
            onSelect: () => {
              void addTrackToPlaylist(playlist.id, trackId)
            },
          })),
      ],
    }),
    [playlists, createPlaylist, addTrackToPlaylist, excludePlaylistId],
  )
}
