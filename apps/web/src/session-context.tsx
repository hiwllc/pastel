import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react'
import { type ApiClient, createApiClient } from './api'
import { OFFLINE_CACHE } from './blob-store'
import { clearLocalDb, openLocalDb } from './db'
import { clearSession, loadSession, type Session, saveSession } from './session'

type SessionContextValue = {
  session: Session | null
  // Cliente já autenticado; null sem sessão
  api: ApiClient | null
  signIn: (session: Session) => void
  signOut: () => void
}

const SessionContext = createContext<SessionContextValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadSession())

  const signIn = useCallback((next: Session) => {
    saveSession(next)
    setSession(next)
  }, [])

  // Desconecta este aparelho: revoga o token na API (best-effort: pode estar
  // offline ou já revogado pelo desktop) e apaga a cópia local da biblioteca
  const signOut = useCallback(() => {
    const current = loadSession()
    if (current) {
      void createApiClient({ apiUrl: current.apiUrl, token: current.token })
        .revokeDevice(current.deviceId)
        .catch(() => {})
    }
    clearSession()
    setSession(null)
    void openLocalDb()
      .then(clearLocalDb)
      .catch(() => {})
    // As músicas baixadas também (podem ser centenas de MB)
    void caches?.delete(OFFLINE_CACHE).catch(() => {})
  }, [])

  const api = useMemo(
    () =>
      session
        ? createApiClient({ apiUrl: session.apiUrl, token: session.token })
        : null,
    [session],
  )

  const value = useMemo(
    () => ({ session, api, signIn, signOut }),
    [session, api, signIn, signOut],
  )

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  )
}

export function useSession() {
  const context = useContext(SessionContext)
  if (!context) {
    throw new Error('useSession precisa estar dentro de <SessionProvider>')
  }
  return context
}
