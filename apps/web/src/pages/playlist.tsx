import { CaretLeft, Play } from 'phosphor-react'
import { Link, useParams } from 'react-router-dom'
import { DownloadPanel } from '../components/download-panel'
import { EmptyState } from '../components/empty-state'
import { TrackRow } from '../components/track-row'
import { useLibrary } from '../library-context'
import { usePlayer } from '../player-context'
import { resolvePlaylistTracks } from '../sync'

export function PlaylistPage() {
  const { id } = useParams()
  const { playlists, tracksById, isLoading } = useLibrary()
  const { play, shuffle } = usePlayer()
  const playlist = playlists.find((item) => item.id === id)

  if (!playlist) {
    return isLoading ? null : (
      <EmptyState title="Playlist não encontrada">
        Ela pode ter deixado de ser sincronizada no Pastelplay.
      </EmptyState>
    )
  }

  const { tracks, pending } = resolvePlaylistTracks(playlist, tracksById)
  const source = {
    kind: 'playlist' as const,
    id: playlist.id,
    name: playlist.name,
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3 px-2">
        <Link
          to="/playlists"
          className="-ml-1 inline-flex items-center gap-1 text-sm text-pastel-500"
        >
          <CaretLeft size={16} /> Playlists
        </Link>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-2xl font-semibold">{playlist.name}</h2>
            <p className="text-xs text-pastel-400">
              {tracks.length} {tracks.length === 1 ? 'música' : 'músicas'}
              {pending > 0 ? ` · ${pending} ainda subindo` : null}
            </p>
          </div>
          {tracks.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                // Com aleatório ligado, nem a primeira faixa é sempre a mesma
                play(
                  tracks,
                  shuffle ? Math.floor(Math.random() * tracks.length) : 0,
                  source,
                )
              }
              className="flex shrink-0 items-center gap-2 rounded-full bg-pastel-900 px-5 py-2.5 text-sm font-medium text-pastel-50"
            >
              <Play size={16} weight="fill" /> Tocar
            </button>
          ) : null}
        </div>
        {tracks.length > 0 ? <DownloadPanel playlist={playlist} /> : null}
      </div>

      {tracks.length === 0 ? (
        <EmptyState title="As músicas ainda estão subindo">
          Deixe o Pastelplay aberto no computador até terminar.
        </EmptyState>
      ) : (
        <ul>
          {tracks.map((track, index) => (
            <li key={track.id}>
              <TrackRow
                track={track}
                onPlay={() => play(tracks, index, source)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
