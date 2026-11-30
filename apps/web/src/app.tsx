import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { HomePage } from './pages/home'
import { PairPage } from './pages/pair'
import { SessionProvider, useSession } from './session-context'

// Sem sessão, qualquer tela leva pro pareamento
function RequireSession({ children }: { children: ReactNode }) {
  const { session } = useSession()
  return session ? children : <Navigate to="/pair" replace />
}

export function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/pair" element={<PairPage />} />
          <Route
            path="/*"
            element={
              <RequireSession>
                <HomePage />
              </RequireSession>
            }
          />
        </Routes>
      </BrowserRouter>
    </SessionProvider>
  )
}
