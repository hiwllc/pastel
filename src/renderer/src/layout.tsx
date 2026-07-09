import { Heart, HouseSimple, ListPlus, MusicNotes, Trash } from 'phosphor-react'
import type React from 'react'
import { useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { cn } from '../../shared/utils'
import { EmptyPlaylist } from './components/empty-playlist'
import { Header } from './components/header'
import { Player } from './components/player'
import { MOCK_LATEST } from './mocks'

type NavigationItem = { title: string; url: string; icon?: React.ReactNode }
type NavigationType = Array<NavigationItem>
type NavigationPlaylistType = Array<
  Omit<NavigationItem, 'icon'> & { color: string }
>

const MENU_ITEMS: NavigationType = [
  {
    title: 'Início',
    url: '/',
    icon: <HouseSimple size={12} />,
  },
  {
    title: 'Biblioteca',
    url: '/library',
    icon: <MusicNotes size={12} />,
  },
  {
    title: 'Favoritas',
    url: '/liked',
    icon: <Heart size={12} />,
  },
]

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

export function Layout() {
  const [hasTracks, setHasTracks] = useState(false)
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true)
  const [isScanning, setIsScanning] = useState(false)
  const [isResetting, setIsResetting] = useState(false)
  const [libraryError, setLibraryError] = useState<string | null>(null)

  const loadLibraryState = useCallback(async () => {
    try {
      setLibraryError(null)
      const { total } = await window.api.library.list({ limit: 1, offset: 0 })
      setHasTracks(total > 0)
    } catch {
      setLibraryError('Não foi possível carregar sua biblioteca.')
    } finally {
      setIsLoadingLibrary(false)
    }
  }, [])

  useEffect(() => {
    void loadLibraryState()
  }, [loadLibraryState])

  const selectDirectory = async () => {
    try {
      setIsScanning(true)
      setLibraryError(null)
      const result = await window.api.library.scan()

      if (!result.cancelled) {
        await loadLibraryState()

        if (result.failed > 0) {
          setLibraryError(
            `${result.failed} arquivo(s) não puderam ser lidos durante a importação.`,
          )
        }
      }
    } catch {
      setLibraryError('Não foi possível indexar essa pasta.')
    } finally {
      setIsScanning(false)
    }
  }

  const resetApplication = async () => {
    try {
      setIsResetting(true)
      setLibraryError(null)
      const result = await window.api.library.reset()

      if (result.confirmed) {
        await loadLibraryState()
      }
    } catch {
      setLibraryError('Não foi possível resetar o aplicativo.')
    } finally {
      setIsResetting(false)
    }
  }

  return (
    <div className="w-full h-dvh bg-pastel-50 grid grid-cols-[240px_1fr]">
      <aside className="relative w-full h-dvh bg-pastel-100 border-r border-r-pastel-300 p-3 space-y-4">
        <h1 className="text-sm font-semibold text-pastel-900 flex gap-2 items-center px-3">
          <MusicNotes size={16} />
          Pastel
        </h1>

        {/* menu */}
        <div className="space-y-5">
          <div className="space-y-1">
            {MENU_ITEMS.map((item) => (
              <NavLink
                to={item.url}
                className={({ isActive }) =>
                  cn(
                    'text-sm px-3 py-2 flex items-center gap-2 text-pastel-500 rounded-sm hover:bg-pastel-200 hover:text-pastel-700 transition-colors',
                    {
                      'bg-pastel-200 text-pastel-700': isActive,
                    },
                  )
                }
                key={item.url}
              >
                {item.icon ? item.icon : null}
                {item.title}
              </NavLink>
            ))}
          </div>

          {hasTracks ? (
            <div className="space-y-2">
              <h4 className="text-xs text-pastel-400 uppercase font-light">
                Playlists
              </h4>

              <div className="space-y-1">
                {MOCK_PLAYLISTS.map((item) => (
                  <NavLink
                    to="#"
                    className="text-xs px-3 py-2 flex items-center gap-2 text-pastel-500 rounded-sm hover:bg-pastel-200 hover:text-pastel-700 transition-colors"
                    key={item.url}
                  >
                    <span
                      className={`inline-flex size-3 rounded-full ${item.color}`}
                    />
                    {item.title}
                  </NavLink>
                ))}

                <NavLink
                  to="#"
                  className="text-xs px-3 py-2 flex items-center gap-2 text-pastel-500 rounded-sm hover:bg-pastel-200 hover:text-pastel-700 transition-colors"
                >
                  <ListPlus size={12} />
                  Nova Playlist
                </NavLink>
              </div>
            </div>
          ) : null}
        </div>

        {hasTracks ? (
          <button
            type="button"
            onClick={resetApplication}
            disabled={isResetting}
            className="absolute bottom-3 left-3 flex w-[216px] items-center gap-2 rounded-sm px-3 py-2 text-xs text-pastel-400 transition-colors hover:bg-accent-pink/20 hover:text-pastel-700 disabled:opacity-60"
          >
            <Trash size={12} />
            {isResetting ? 'Resetando...' : 'Resetar aplicativo'}
          </button>
        ) : null}
      </aside>

      <main className="h-dvh overflow-y-scroll pb-28">
        {isLoadingLibrary ? (
          <>
            <Header />
            <div className="grid min-h-[calc(100dvh-80px)] place-items-center">
              <p className="text-sm text-pastel-400">
                Carregando biblioteca...
              </p>
            </div>
          </>
        ) : null}

        {!isLoadingLibrary && !hasTracks ? (
          <>
            <Header />

            <div className="grid min-h-[calc(100dvh-80px)] place-items-center px-10">
              <div className="space-y-4">
                {libraryError ? (
                  <p className="rounded-lg bg-accent-pink/20 px-4 py-3 text-xs text-pastel-700">
                    {libraryError}
                  </p>
                ) : null}

                <EmptyPlaylist
                  isScanning={isScanning}
                  onSelect={selectDirectory}
                />
              </div>
            </div>
          </>
        ) : null}

        {!isLoadingLibrary && hasTracks ? <Outlet /> : null}

        {!isLoadingLibrary && hasTracks ? (
          <Player track={MOCK_LATEST[0]} />
        ) : null}
      </main>
    </div>
  )
}
