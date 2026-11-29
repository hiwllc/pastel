import { Header } from '@renderer/components/header'
import { CardCloudBadge } from '@renderer/components/playlist-cloud-status'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCloud } from '../cloud-context'
import { getPlaylistColor } from '../playlist-color'
import { usePlaylists } from '../playlist-context'

export function PlaylistsPage() {
  const { playlists } = usePlaylists()
  const { getPlaylistStatus } = useCloud()
  const [search, setSearch] = useState('')

  const sortedPlaylists = [...playlists].sort(
    (a, b) => b.createdAt - a.createdAt,
  )

  const filteredPlaylists = search
    ? sortedPlaylists.filter((playlist) =>
        playlist.name.toLowerCase().includes(search.toLowerCase()),
      )
    : sortedPlaylists

  return (
    <>
      <Header
        title="Playlists"
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar playlist"
      />

      <div className="px-4 sm:px-6 md:px-10 pb-10">
        <p className="mb-6 text-xs text-pastel-400">
          {filteredPlaylists.length}{' '}
          {filteredPlaylists.length === 1 ? 'playlist' : 'playlists'}
        </p>

        {filteredPlaylists.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredPlaylists.map((playlist) => (
              <Link
                to={`/playlists/${playlist.id}`}
                className="space-y-3"
                key={playlist.id}
              >
                <div
                  className={`relative w-full h-40 ${getPlaylistColor(playlist.id)} rounded-2xl`}
                >
                  <CardCloudBadge status={getPlaylistStatus(playlist.id)} />
                </div>

                <div className="w-full">
                  <h3 className="text-wrap text-sm text-pastel-900 font-medium">
                    {playlist.name}
                  </h3>
                  <small className="text-pastel-400/80">
                    {playlist.trackCount}{' '}
                    {playlist.trackCount === 1 ? 'música' : 'músicas'}
                  </small>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <p className="py-20 text-center text-sm text-pastel-400">
            {search
              ? `Nenhuma playlist encontrada para "${search}".`
              : 'Você ainda não tem playlists.'}
          </p>
        )}
      </div>
    </>
  )
}
