import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/layout'
import { DownloadsProvider } from './downloads-context'
import { LibraryProvider } from './library-context'
import { PairPage } from './pages/pair'
import { PlaylistPage } from './pages/playlist'
import { PlaylistsPage } from './pages/playlists'
import { SettingsPage } from './pages/settings'
import { TracksPage } from './pages/tracks'
import { PlayerProvider } from './player-context'
import { SessionProvider, useSession } from './session-context'

// Sem sessão, qualquer tela leva pro pareamento. Com sessão, a biblioteca e
// o player ficam montados entre as trocas de tela (a música não para)
function Authenticated({ children }: { children: ReactNode }) {
  const { session } = useSession()
  if (!session) {
    return <Navigate to="/pair" replace />
  }
  return (
    <LibraryProvider>
      <DownloadsProvider>
        <PlayerProvider>{children}</PlayerProvider>
      </DownloadsProvider>
    </LibraryProvider>
  )
}

export function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/pair" element={<PairPage />} />
          <Route
            element={
              <Authenticated>
                <Layout />
              </Authenticated>
            }
          >
            <Route index element={<TracksPage />} />
            <Route path="playlists" element={<PlaylistsPage />} />
            <Route path="playlists/:id" element={<PlaylistPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </SessionProvider>
  )
}
