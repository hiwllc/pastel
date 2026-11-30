import {
  CaretRight,
  CheckCircle,
  CloudArrowDown,
  Playlist,
} from 'phosphor-react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/empty-state'
import { useDownloads } from '../downloads-context'
import { useLibrary } from '../library-context'
import { resolvePlaylistTracks } from '../sync'

export function PlaylistsPage() {
  const { playlists, tracksById, isLoading } = useLibrary()
  const { isOffline, playlistStatus } = useDownloads()

  if (!isLoading && playlists.length === 0) {
    return (
      <EmptyState title="Nenhuma playlist sincronizada">
        No Pastelplay, abra uma playlist e escolha “Sincronizar com a nuvem” no
        menu ⋯.
      </EmptyState>
    )
  }

  return (
    <ul className="space-y-1">
      {playlists.map((playlist) => {
        const { tracks, pending } = resolvePlaylistTracks(playlist, tracksById)
        return (
          <li key={playlist.id}>
            <Link
              to={`/playlists/${playlist.id}`}
              className="flex items-center gap-3 rounded-xl px-3 py-3 active:bg-pastel-200"
            >
              <span className="flex size-12 items-center justify-center rounded-lg bg-pastel-300 text-pastel-700">
                <Playlist size={24} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {playlist.name}
                </span>
                <span className="block text-xs text-pastel-400">
                  {tracks.length} {tracks.length === 1 ? 'música' : 'músicas'}
                  {pending > 0 ? ` · ${pending} subindo` : null}
                </span>
              </span>
              {isOffline(playlist.id) ? (
                <OfflineBadge status={playlistStatus(playlist)} />
              ) : null}
              <CaretRight size={18} className="text-pastel-400" />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function OfflineBadge({ status }: { status: { total: number; done: number } }) {
  const isComplete = status.total > 0 && status.done === status.total
  return isComplete ? (
    <CheckCircle
      size={18}
      weight="fill"
      className="text-pastel-600"
      aria-label="Disponível offline"
    />
  ) : (
    <CloudArrowDown
      size={18}
      className="animate-pulse text-pastel-500"
      aria-label="Baixando pra ouvir offline"
    />
  )
}
