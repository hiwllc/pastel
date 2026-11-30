import { ArrowsClockwise, GearSix } from 'phosphor-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useLibrary } from '../library-context'
import { cn } from '../utils'
import { MiniPlayer } from './mini-player'
import { NowPlaying } from './now-playing'

const TABS = [
  { to: '/', label: 'Músicas' },
  { to: '/playlists', label: 'Playlists' },
]

export function Layout() {
  const { isSyncing, syncError } = useLibrary()
  const location = useLocation()
  const [isExpanded, setIsExpanded] = useState(false)
  const showTabs =
    location.pathname === '/' || location.pathname === '/playlists'

  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between py-2">
          <h1 className="text-2xl font-semibold">Pastel</h1>
          <div className="flex items-center gap-1 text-pastel-500">
            {isSyncing ? (
              <ArrowsClockwise
                size={18}
                className="animate-spin"
                aria-label="Sincronizando"
              />
            ) : null}
            <Link
              to="/settings"
              className="flex size-10 items-center justify-center"
              aria-label="Ajustes"
            >
              <GearSix size={22} />
            </Link>
          </div>
        </div>
        {syncError ? (
          <p className="pb-2 text-xs text-pastel-400">{syncError}</p>
        ) : null}
        {showTabs ? (
          <nav className="flex gap-1 rounded-xl bg-pastel-200/60 p-1 text-sm">
            {TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                end
                className={({ isActive }) =>
                  cn(
                    'flex-1 rounded-lg py-1.5 text-center text-pastel-500 transition-colors',
                    {
                      'bg-pastel-50 font-medium text-pastel-900 shadow-sm':
                        isActive,
                    },
                  )
                }
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>
        ) : null}
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-2 pb-4">
        <Outlet />
      </main>

      <footer className="shrink-0 pb-[env(safe-area-inset-bottom)]">
        <MiniPlayer onExpand={() => setIsExpanded(true)} />
      </footer>

      {isExpanded ? <NowPlaying onClose={() => setIsExpanded(false)} /> : null}
    </div>
  )
}
