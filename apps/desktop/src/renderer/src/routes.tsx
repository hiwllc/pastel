import { Route } from 'react-router-dom'
import { Router } from '../../shared/electron-router'
import { Layout } from './layout'
import { CloudPage } from './pages/cloud'
import { HomePage } from './pages/home'
import { LibraryPage } from './pages/library'
import { LikedPage } from './pages/liked'
import { PlaylistPage } from './pages/playlist'
import { PlaylistsPage } from './pages/playlists'

export function AppRoutes(): React.JSX.Element {
  return (
    <Router
      main={
        <Route path="/" element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/liked" element={<LikedPage />} />
          <Route path="/playlists" element={<PlaylistsPage />} />
          <Route path="/playlists/:id" element={<PlaylistPage />} />
          <Route path="/cloud" element={<CloudPage />} />
        </Route>
      }
    />
  )
}
