import { Header } from '@renderer/components/header'
import {
  CardCloudBadge,
  PlaylistCloudIcon,
} from '@renderer/components/playlist-cloud-status'
import { TrackCard } from '@renderer/components/track-card'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { LibraryTrack } from '../../../shared/library'
import { useCloud } from '../cloud-context'
import { getGreeting } from '../greeting'
import { useLibrary } from '../library-context'
import { usePlayer } from '../player-context'
import { getPlaylistColor } from '../playlist-color'
import { usePlaylists } from '../playlist-context'
import { useAddToPlaylistMenuItem } from '../use-add-to-playlist-menu-item'
import { useCloudMenuItems } from '../use-cloud-menu-items'

const RECENTLY_PLAYED_LIMIT = 10

export function HomePage() {
  const { playlists } = usePlaylists()
  const buildCloudItems = useCloudMenuItems()
  const { getStatus: getCloudStatus, getPlaylistStatus } = useCloud()
  const buildAddToPlaylistItem = useAddToPlaylistMenuItem()
  const { toggleLiked, subscribeLikedChange } = useLibrary()
  const { currentTrack, isPlaying, play } = usePlayer()
  const [search, setSearch] = useState('')

  const [recentlyPlayed, setRecentlyPlayed] = useState<Array<LibraryTrack>>([])
  const [isLoadingRecentlyPlayed, setIsLoadingRecentlyPlayed] = useState(true)
  const [userName, setUserName] = useState<string | null>(null)

  useEffect(() => {
    const load = () =>
      window.api.library
        .listRecentlyPlayed(RECENTLY_PLAYED_LIMIT)
        .then(setRecentlyPlayed)
        .catch(() => {})
        .finally(() => setIsLoadingRecentlyPlayed(false))

    void load()

    // Tocou no celular com esta tela aberta
    return window.api.library.onActivityChanged(({ playsChanged }) => {
      if (playsChanged) {
        void load()
      }
    })
  }, [])

  useEffect(() => {
    window.api.system
      .getUserName()
      .then(setUserName)
      .catch(() => {})
  }, [])

  const greeting = getGreeting(new Date().getHours())
  const title = userName ? `${greeting}, ${userName}` : greeting

  // Cobre likes feitos aqui e em qualquer outro lugar (ex.: coração do Player)
  useEffect(
    () =>
      subscribeLikedChange(({ id, likedAt }) => {
        setRecentlyPlayed((current) =>
          current.map((track) =>
            track.id === id ? { ...track, likedAt } : track,
          ),
        )
      }),
    [subscribeLikedChange],
  )

  const handleToggleLike = async (trackId: number) => {
    await toggleLiked(trackId)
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
        title={title}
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
                {(() => {
                  const cloudStatus = getPlaylistStatus(playlist.id)
                  return cloudStatus ? (
                    <PlaylistCloudIcon
                      status={cloudStatus}
                      size={14}
                      className="ml-auto mr-4 text-pastel-500"
                    />
                  ) : null
                })()}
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
              <div className="space-y-px">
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
                    cloudStatus={getCloudStatus(track.id)}
                    menuItems={[
                      buildAddToPlaylistItem(track.id),
                      ...buildCloudItems(track.id),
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
