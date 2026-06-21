import { Route } from 'react-router-dom'
import { Router } from '../../shared/electron-router'
import { HomePage } from './pages/home'
import { LikedPage } from './pages/liked'
import { LibraryPage } from './pages/library'

import { Layout } from './layout'

export function AppRoutes(): React.JSX.Element {
  return (
    <Router
      main={
        <Route path="/" element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/liked" element={<LikedPage />} />
        </Route>
      }
    />
  )
}
