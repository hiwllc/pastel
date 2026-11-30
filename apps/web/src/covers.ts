import type { ApiClient } from './api'
import type { LocalDb } from './db'

// Renova antes de expirar: uma URL que vence no meio do carregamento falha
const REFRESH_MARGIN_MS = 10 * 60 * 1000

// URLs assinadas de capa (24 h): memória → IndexedDB → API. Pedidos da mesma
// capa ao mesmo tempo (a faixa na lista e no player) viram um só
export function createCoverCache({
  api,
  db,
  now = Date.now,
}: {
  api: Pick<ApiClient, 'coverUrl'>
  db: LocalDb
  now?: () => number
}) {
  const memory = new Map<string, { url: string; expiresAt: number }>()
  const inFlight = new Map<string, Promise<string | null>>()

  const isFresh = (entry: { expiresAt: number } | undefined) =>
    entry !== undefined && entry.expiresAt - now() > REFRESH_MARGIN_MS

  const fetchUrl = async (trackId: string): Promise<string | null> => {
    const stored = await db.get('covers', trackId)
    if (stored && isFresh(stored)) {
      memory.set(trackId, stored)
      return stored.url
    }
    try {
      const signed = await api.coverUrl(trackId)
      const entry = { trackId, url: signed.url, expiresAt: signed.expiresAt }
      memory.set(trackId, entry)
      await db.put('covers', entry)
      return signed.url
    } catch {
      // Offline: uma URL vencida ainda pode estar no cache HTTP do navegador
      return stored?.url ?? null
    }
  }

  return {
    // Síncrono, pra pintar sem piscar quando já está em memória
    peek: (trackId: string): string | null => {
      const entry = memory.get(trackId)
      return isFresh(entry) ? (entry?.url ?? null) : null
    },
    get: (trackId: string): Promise<string | null> => {
      const cached = memory.get(trackId)
      if (cached && isFresh(cached)) {
        return Promise.resolve(cached.url)
      }
      const pending = inFlight.get(trackId)
      if (pending) {
        return pending
      }
      const request = fetchUrl(trackId).finally(() => inFlight.delete(trackId))
      inFlight.set(trackId, request)
      return request
    },
  }
}

export type CoverCache = ReturnType<typeof createCoverCache>
