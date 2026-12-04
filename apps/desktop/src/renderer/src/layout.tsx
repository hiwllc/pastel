import {
  Cloud,
  Heart,
  HouseSimple,
  ListPlus,
  MusicNotes,
  Play,
  Playlist as PlaylistIcon,
  Trash,
} from 'phosphor-react'
import type React from 'react'
import {
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { cn } from '../../shared/utils'
import { CloudProvider, useCloud } from './cloud-context'
import { EmptyPlaylist } from './components/empty-playlist'
import { Header } from './components/header'
import { Player } from './components/player'
import { PlayingIndicator } from './components/playing-indicator'
import { PlaylistCloudIcon } from './components/playlist-cloud-status'
import { ScanErrorNotice } from './components/scan-error-notice'
import { Tooltip } from './components/tooltip'
import { UpdateNotice } from './components/update-notice'
import { LibraryProvider, useLibrary } from './library-context'
import { MainScrollContext } from './main-scroll-context'
import { PlayerProvider, usePlayer } from './player-context'
import { getPlaylistColor } from './playlist-color'
import { PlaylistProvider, usePlaylists } from './playlist-context'

type NavigationItem = { title: string; url: string; icon?: React.ReactNode }
type NavigationType = Array<NavigationItem>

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
  {
    title: 'Playlists',
    url: '/playlists',
    icon: <PlaylistIcon size={12} />,
  },
  {
    title: 'Nuvem',
    url: '/cloud',
    icon: <Cloud size={12} />,
  },
]

function formatScanPath(path: string): string {
  return path.split(/[/\\]/).filter(Boolean).slice(-2).join('/')
}

const SIDEBAR_WIDTH_EXPANDED = 240
const SIDEBAR_WIDTH_COLLAPSED = 64
const SIDEBAR_AUTO_COLLAPSE_BREAKPOINT = 1000

export function Layout() {
  return (
    <LibraryProvider>
      <PlayerProvider>
        <PlaylistProvider>
          <CloudProvider>
            <LayoutContent />
          </CloudProvider>
        </PlaylistProvider>
      </PlayerProvider>
    </LibraryProvider>
  )
}

function LayoutContent() {
  const {
    hasAnyTracks,
    isLoading: isLoadingLibrary,
    isScanning,
    isResetting,
    scanProgress,
    error: libraryError,
    scanFailedPaths,
    scan: selectDirectory,
    reset: resetApplication,
  } = useLibrary()
  const { playlists, error: playlistsError, createPlaylist } = usePlaylists()
  const { currentTrack, isPlaying, sourcePlaylist } = usePlayer()
  const { statuses: cloudStatuses, getPlaylistStatus } = useCloud()
  // Faixas na fila ou subindo agora: badge no item "Nuvem" do menu
  let cloudPending = 0
  for (const status of cloudStatuses.values()) {
    if (status.status === 'queued' || status.status === 'uploading') {
      cloudPending += 1
    }
  }
  const hasTracks = hasAnyTracks
  const [isCreatingPlaylist, setIsCreatingPlaylist] = useState(false)
  const [newPlaylistName, setNewPlaylistName] = useState('')
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(
    () => window.innerWidth < SIDEBAR_AUTO_COLLAPSE_BREAKPOINT,
  )
  const isBelowBreakpointRef = useRef(
    window.innerWidth < SIDEBAR_AUTO_COLLAPSE_BREAKPOINT,
  )
  const sidebarWidth = isSidebarCollapsed
    ? SIDEBAR_WIDTH_COLLAPSED
    : SIDEBAR_WIDTH_EXPANDED
  const mainRef = useRef<HTMLElement>(null)
  const location = useLocation()

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally re-runs on route change to reset the shared <main> scroll position, not because the effect body reads location.pathname
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0)
  }, [location.pathname])

  useEffect(() => {
    const handleResize = () => {
      const isBelowBreakpoint =
        window.innerWidth < SIDEBAR_AUTO_COLLAPSE_BREAKPOINT

      if (isBelowBreakpoint !== isBelowBreakpointRef.current) {
        isBelowBreakpointRef.current = isBelowBreakpoint
        setIsSidebarCollapsed(isBelowBreakpoint)
      }
    }

    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const startCreatingPlaylist = () => {
    setIsCreatingPlaylist(true)
    setNewPlaylistName('')
  }

  const cancelCreatingPlaylist = () => {
    setIsCreatingPlaylist(false)
    setNewPlaylistName('')
  }

  const submitNewPlaylist = async () => {
    const name = newPlaylistName.trim()

    if (!name) {
      cancelCreatingPlaylist()
      return
    }

    await createPlaylist(name)
    cancelCreatingPlaylist()
  }

  const handleNewPlaylistKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      void submitNewPlaylist()
    } else if (event.key === 'Escape') {
      cancelCreatingPlaylist()
    }
  }

  return (
    <div
      style={{ '--sidebar-width': `${sidebarWidth}px` } as CSSProperties}
      className="w-full h-dvh bg-pastel-50 grid grid-cols-[var(--sidebar-width)_1fr] transition-[grid-template-columns] duration-200"
    >
      <aside className="relative h-dvh overflow-hidden bg-pastel-100 border-r border-r-pastel-300 p-3 space-y-4">
        <Tooltip
          label="Expandir barra lateral"
          placement="right"
          disabled={!isSidebarCollapsed}
          className="block w-full"
        >
          <button
            type="button"
            onClick={() => setIsSidebarCollapsed((current) => !current)}
            aria-label={
              isSidebarCollapsed
                ? 'Expandir barra lateral'
                : 'Colapsar barra lateral'
            }
            className={cn(
              'flex w-full items-center gap-2 rounded-sm p-1 text-sm font-semibold text-pastel-900 transition-colors hover:bg-pastel-200',
              { 'justify-center': isSidebarCollapsed },
            )}
          >
            <MusicNotes size={16} />
            {isSidebarCollapsed ? null : 'Pastel'}
          </button>
        </Tooltip>

        {/* menu */}
        <div className="space-y-5">
          <div className="space-y-1">
            {MENU_ITEMS.map((item) => (
              <Tooltip
                key={item.url}
                label={
                  item.url === '/cloud' && cloudPending > 0
                    ? `${item.title} (${cloudPending} enviando)`
                    : item.title
                }
                placement="right"
                disabled={!isSidebarCollapsed}
                className="block w-full"
              >
                <NavLink
                  to={item.url}
                  aria-label={isSidebarCollapsed ? item.title : undefined}
                  className={({ isActive }) =>
                    cn(
                      'relative text-sm px-3 py-2 flex items-center gap-2 text-pastel-500 rounded-sm hover:bg-pastel-200 hover:text-pastel-700 transition-colors',
                      {
                        'bg-pastel-200 text-pastel-700': isActive,
                        'justify-center px-0': isSidebarCollapsed,
                      },
                    )
                  }
                >
                  {item.icon ? item.icon : null}
                  {isSidebarCollapsed ? null : item.title}
                  {item.url === '/cloud' && cloudPending > 0 ? (
                    isSidebarCollapsed ? (
                      <span className="absolute top-1.5 right-4 size-1.5 rounded-full bg-accent-pink-text" />
                    ) : (
                      <span className="ml-auto rounded-full bg-pastel-300 px-1.5 text-[10px] leading-4 text-pastel-700">
                        {cloudPending}
                      </span>
                    )
                  ) : null}
                </NavLink>
              </Tooltip>
            ))}
          </div>

          {hasTracks && !isSidebarCollapsed ? (
            <div className="space-y-2">
              <h4 className="text-xs text-pastel-400 uppercase font-light">
                Playlists
              </h4>

              <div className="space-y-1">
                {playlists.map((playlist) => (
                  <NavLink
                    to={`/playlists/${playlist.id}`}
                    className={({ isActive }) =>
                      cn(
                        'text-xs px-3 py-2 flex items-center gap-2 text-pastel-500 rounded-sm hover:bg-pastel-200 hover:text-pastel-700 transition-colors',
                        { 'bg-pastel-200 text-pastel-700': isActive },
                      )
                    }
                    key={playlist.id}
                  >
                    <span
                      className={cn(
                        'inline-flex size-3 rounded-full',
                        getPlaylistColor(playlist.id),
                      )}
                    />
                    <span className="min-w-0 truncate">{playlist.name}</span>
                    <PlaylistSidebarIndicators
                      cloudStatus={getPlaylistStatus(playlist.id)}
                      isSource={sourcePlaylist?.id === playlist.id}
                      isPlaying={isPlaying}
                    />
                  </NavLink>
                ))}

                {isCreatingPlaylist ? (
                  <input
                    // biome-ignore lint/a11y/noAutofocus: opening this input is an explicit user action (clicking "Nova Playlist"), not page load
                    autoFocus
                    value={newPlaylistName}
                    onChange={(event) => setNewPlaylistName(event.target.value)}
                    onKeyDown={handleNewPlaylistKeyDown}
                    onBlur={cancelCreatingPlaylist}
                    placeholder="Nome da playlist"
                    className="w-full rounded-sm bg-pastel-200 px-3 py-2 text-xs text-pastel-700 outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={startCreatingPlaylist}
                    className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-xs text-pastel-500 transition-colors hover:bg-pastel-200 hover:text-pastel-700"
                  >
                    <ListPlus size={12} />
                    Nova Playlist
                  </button>
                )}

                {playlistsError ? (
                  <p className="px-3 text-xs text-accent-pink-text">
                    {playlistsError}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        {hasTracks ? (
          <Tooltip
            label="Resetar aplicativo"
            placement="right"
            disabled={!isSidebarCollapsed}
            className={cn(
              'absolute bottom-3',
              isSidebarCollapsed ? 'left-1/2 -translate-x-1/2' : 'left-3',
            )}
          >
            <button
              type="button"
              onClick={resetApplication}
              disabled={isResetting}
              aria-label={isSidebarCollapsed ? 'Resetar aplicativo' : undefined}
              className={cn(
                'flex items-center gap-2 rounded-sm px-3 py-2 text-xs text-pastel-400 transition-colors hover:bg-accent-pink/20 hover:text-pastel-700 disabled:opacity-60',
                isSidebarCollapsed ? 'justify-center px-2' : 'w-54',
              )}
            >
              <Trash size={12} />
              {isSidebarCollapsed
                ? null
                : isResetting
                  ? 'Resetando...'
                  : 'Resetar aplicativo'}
            </button>
          </Tooltip>
        ) : null}
      </aside>

      <main
        ref={mainRef}
        className={cn('relative h-dvh overflow-y-scroll', {
          'pb-28': currentTrack,
        })}
      >
        <MainScrollContext.Provider value={mainRef}>
          {isLoadingLibrary ? (
            <>
              <Header title="Carregando..." />
              <div className="grid min-h-[calc(100dvh-80px)] place-items-center">
                <p className="text-sm text-pastel-400">
                  Carregando biblioteca...
                </p>
              </div>
            </>
          ) : null}

          {!isLoadingLibrary && !hasTracks ? (
            <>
              <Header title="Pastelplay" />

              <div className="grid min-h-[calc(100dvh-80px)] place-items-center px-4 sm:px-6 md:px-10">
                <div className="space-y-4">
                  {libraryError ? (
                    <ScanErrorNotice
                      error={libraryError}
                      failedPaths={scanFailedPaths}
                    />
                  ) : null}

                  <EmptyPlaylist
                    isScanning={isScanning}
                    onSelect={selectDirectory}
                    currentFile={
                      scanProgress
                        ? formatScanPath(scanProgress.currentPath)
                        : null
                    }
                  />
                </div>
              </div>
            </>
          ) : null}

          {!isLoadingLibrary && hasTracks ? <Outlet /> : null}

          {!isLoadingLibrary && hasTracks && currentTrack ? <Player /> : null}
        </MainScrollContext.Provider>
      </main>

      <UpdateNotice
        isPlayerVisible={
          !isLoadingLibrary && hasTracks && currentTrack !== null
        }
      />
    </div>
  )
}

// À direita do nome da playlist na sidebar: estado na nuvem e se é a playlist
// tocando agora (barrinhas tocando, play parado)
function PlaylistSidebarIndicators({
  cloudStatus,
  isSource,
  isPlaying,
}: {
  cloudStatus: ReturnType<ReturnType<typeof useCloud>['getPlaylistStatus']>
  isSource: boolean
  isPlaying: boolean
}) {
  if (!cloudStatus && !isSource) {
    return null
  }

  return (
    <span className="ml-auto flex shrink-0 items-center gap-1.5">
      {cloudStatus ? (
        <PlaylistCloudIcon status={cloudStatus} className="text-pastel-400" />
      ) : null}
      {isSource ? (
        isPlaying ? (
          <PlayingIndicator className="text-pastel-700" />
        ) : (
          <Play size={12} weight="fill" className="text-pastel-500" />
        )
      ) : null}
    </span>
  )
}
