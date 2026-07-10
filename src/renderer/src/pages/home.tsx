import { Header } from '@renderer/components/header'
import { TrackCard } from '@renderer/components/track-card'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { LibraryTrack } from '../../../shared/library'
import { useLibrary } from '../library-context'
import { usePlayer } from '../player-context'
import { getPlaylistColor } from '../playlist-color'
import { usePlaylists } from '../playlist-context'

const RECENTLY_PLAYED_LIMIT = 10

export function HomePage() {
  const { playlists, addTrackToPlaylist } = usePlaylists()
  const { toggleLiked } = useLibrary()
  const { currentTrack, isPlaying, play } = usePlayer()
  const [search, setSearch] = useState('')

  const [recentlyPlayed, setRecentlyPlayed] = useState<Array<LibraryTrack>>([])
  const [isLoadingRecentlyPlayed, setIsLoadingRecentlyPlayed] = useState(true)

  useEffect(() => {
    window.api.library
      .listRecentlyPlayed(RECENTLY_PLAYED_LIMIT)
      .then(setRecentlyPlayed)
      .catch(() => {})
      .finally(() => setIsLoadingRecentlyPlayed(false))
  }, [])

  const handleToggleLike = async (trackId: number) => {
    const result = await toggleLiked(trackId)

    if (result) {
      setRecentlyPlayed((current) =>
        current.map((track) =>
          track.id === trackId ? { ...track, likedAt: result.likedAt } : track,
        ),
      )
    }
  }

  const recentPlaylists = [...playlists].sort(
    (a, b) => b.createdAt - a.createdAt,
  )

  const filteredPlaylists = search
    ? recentPlaylists.filter((playlist) =>
        playlist.name.toLowerCase().includes(search.toLowerCase()),
      )
    : recentPlaylists

  return (
    <>
      <Header
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar playlist"
      />

      <div className="px-4 sm:px-6 md:px-10 pb-10 space-y-10">
        {!search && recentPlaylists.length > 0 ? (
          <div className="grid grid-cols-1 grid-rows-1 md:grid-cols-2 gap-4">
            {recentPlaylists.slice(0, 2).map((playlist) => (
              <Link
                to={`/playlists/${playlist.id}`}
                key={playlist.id}
                className="bg-pastel-100 rounded-2xl flex items-center gap-4 hover:bg-pastel-300 transition-colors"
              >
                <div
                  className={`${getPlaylistColor(playlist.id)} size-16 rounded-l-2xl`}
                />
                <span className="text-sm text-pastel-700 font-medium">
                  {playlist.name}
                </span>
              </Link>
            ))}
          </div>
        ) : null}

        <div className="space-y-6">
          <h3 className="text-sm text-pastel-500">
            {search ? 'Resultados' : 'Playlists Recentes'}
          </h3>

          {filteredPlaylists.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredPlaylists.map((playlist) => (
                <Link
                  to={`/playlists/${playlist.id}`}
                  className="space-y-3"
                  key={playlist.id}
                >
                  <div
                    className={`w-full h-40 ${getPlaylistColor(playlist.id)} rounded-2xl`}
                  />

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
            <p className="text-sm text-pastel-400">
              {search
                ? `Nenhuma playlist encontrada para "${search}".`
                : 'Você ainda não tem playlists.'}
            </p>
          )}
        </div>

        {!search ? (
          <div className="space-y-6">
            <h3 className="text-sm text-pastel-500">Tocadas Recentemente</h3>

            {isLoadingRecentlyPlayed ? (
              <p className="text-sm text-pastel-400">Carregando...</p>
            ) : null}

            {!isLoadingRecentlyPlayed && recentlyPlayed.length === 0 ? (
              <p className="text-sm text-pastel-400">
                Nenhuma música tocada ainda.
              </p>
            ) : null}

            {!isLoadingRecentlyPlayed && recentlyPlayed.length > 0 ? (
              <div>
                {recentlyPlayed.map((track, index) => (
                  <TrackCard
                    key={track.id}
                    track={{
                      title: track.title,
                      artist: track.artist,
                      url: track.path,
                      coverUrl: track.coverUrl,
                      duration: track.duration,
                      order: index + 1,
                    }}
                    onPlay={() => play(track)}
                    isActive={currentTrack?.id === track.id}
                    isPlaying={isPlaying}
                    isLiked={track.likedAt !== null}
                    onToggleLike={() => {
                      void handleToggleLike(track.id)
                    }}
                    menuItems={[
                      {
                        key: 'add-to-playlist',
                        label: 'Adicionar à playlist',
                        items:
                          playlists.length > 0
                            ? playlists.map((playlist) => ({
                                key: `playlist-${playlist.id}`,
                                label: playlist.name,
                                onSelect: () =>
                                  addTrackToPlaylist(playlist.id, track.id),
                              }))
                            : [
                                {
                                  key: 'no-playlists',
                                  label: 'Nenhuma playlist ainda',
                                },
                              ],
                      },
                    ]}
                  />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  )
}
