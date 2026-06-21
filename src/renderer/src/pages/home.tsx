import type React from 'react'

type NavigationItem = { title: string; url: string; icon?: React.ReactNode }
type NavigationPlaylistType = Array<
  Omit<NavigationItem, 'icon'> & { color: string }
>
// @todo precisa corrigir o tipo de playlist
type TrackItem = {
  title: string
  playlist: { color: string }
  artist: string
  url: string
}

const MOCK_PLAYLISTS: NavigationPlaylistType = [
  {
    title: 'This is How We Feel #001',
    url: '<cuid>',
    color: 'bg-accent-green-text/30',
  },
  {
    title: 'This is How We Feel #002',
    url: '<cuid>',
    color: 'bg-accent-pink/30',
  },
]

const MOCK_LATEST: Array<TrackItem> = [
  {
    title: 'Walk The Line',
    url: '<cuid>',
    playlist: {
      color: 'bg-accent-pink/30',
    },
    artist: 'WLLC',
  },
  {
    title: 'Pieces Of Me',
    url: '<cuid>',
    playlist: {
      color: 'bg-accent-pink/30',
    },
    artist: 'WLLC',
  },
]

export function HomePage() {
  return (
    <div className="w-full h-dvh grid place-items-center">
      <header className="w-full h-20 flex items-center justify-between px-10">
        <h3 className="font-medium text-pastel-400">Bom dia, Wallace</h3>
        <div className="size-12 grid place-items-center bg-pastel-300 rounded-full">
          <span className="text-sm text-pastel-700/50">WO</span>
        </div>
      </header>

      <div className="w-full h-[calc(100dvh-80px)] px-10 space-y-10">
        {/* Grid de Playlists */}
        <div className="grid grid-cols-1 grid-rows-1 md:grid-cols-2 gap-4">
          {MOCK_PLAYLISTS.map((playlist) => (
            <div
              key={playlist.url}
              className="bg-pastel-100 rounded-2xl flex items-center gap-4 hover:bg-pastel-300 transition-colors"
            >
              <div className={`${playlist.color} size-16 rounded-l-2xl`} />
              <span className="text-sm text-pastel-700 font-medium">
                {playlist.title}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-6">
          <h3 className="text-sm text-pastel-500">Playlists Recentes</h3>

          {/* Playlists recentes */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {MOCK_PLAYLISTS.map((playlist) => (
              <div className="space-y-3" key={playlist.url}>
                <div className={`w-full h-40 ${playlist.color} rounded-2xl`} />

                <div className="w-full">
                  <h3 className="text-wrap text-sm text-pastel-900 font-medium">
                    {playlist.title}
                  </h3>
                  <small className="text-pastel-400/80">19 músicas</small>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <h3 className="text-sm text-pastel-500">Tocadas Recentemente</h3>

          {/* Playlists recentes */}
          <div>
            {MOCK_LATEST.map((track) => (
              <div
                className="flex gap-3 items-center p-2 hover:bg-pastel-200/60 rounded-xl transition-colors"
                key={track.url}
              >
                <div className={`size-12 ${track.playlist.color} rounded-xl`} />

                <div className="leading-tight">
                  <h3 className="text-sm font-medium text-pastel-800">
                    {track.title}
                  </h3>
                  <small className="text-xs font-medium text-pastel-400/60">
                    {track.artist}
                  </small>
                </div>

                <span className="text-xs text-pastel-400/50 ml-auto">
                  há 12 min
                </span>

                {/* <div className="w-full">
                  <h3 className="text-wrap text-sm text-pastel-900 font-medium">{playlist.title}</h3>
                  <small className="text-pastel-400/80">19 músicas</small>
                </div> */}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
