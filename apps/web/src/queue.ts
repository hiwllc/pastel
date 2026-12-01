// Regras da fila, sem áudio nem React (testáveis sozinhas)

// Depois disso, "anterior" volta pro começo da faixa em vez de trocar de faixa
// (o mesmo comportamento de qualquer player de música)
export const RESTART_THRESHOLD_SECONDS = 3

export function nextIndex(index: number, length: number): number | null {
  return index + 1 < length ? index + 1 : null
}

export function previousTarget(
  index: number,
  currentTime: number,
): { kind: 'restart' } | { kind: 'track'; index: number } {
  if (currentTime > RESTART_THRESHOLD_SECONDS || index === 0) {
    return { kind: 'restart' }
  }
  return { kind: 'track', index: index - 1 }
}

// Ordem aleatória a partir de uma faixa: ela vem primeiro e o resto é
// embaralhado (Fisher-Yates), então nenhuma repete antes de a fila acabar e
// "anterior" volta pela mesma ordem
export function shuffledFrom<T>(
  list: Array<T>,
  startIndex: number,
  random: () => number = Math.random,
): Array<T> {
  const first = list[startIndex]
  if (first === undefined) {
    return [...list]
  }
  const rest = list.filter((_, index) => index !== startIndex)
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  return [first, ...rest]
}

// Liga/desliga persistido no aparelho (best-effort: modo privado pode negar)
const SHUFFLE_STORAGE_KEY = 'pastel:shuffle'

export function loadShuffle(): boolean {
  try {
    return localStorage.getItem(SHUFFLE_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function saveShuffle(enabled: boolean) {
  try {
    localStorage.setItem(SHUFFLE_STORAGE_KEY, enabled ? '1' : '0')
  } catch {
    // Sem armazenamento: vale só nesta sessão
  }
}

// URLs de streaming valem 6 h; renova com folga pra não vencer no meio da faixa
const STREAM_REFRESH_MARGIN_MS = 30 * 60 * 1000

export function createStreamUrlCache({
  fetchUrl,
  now = Date.now,
}: {
  fetchUrl: (trackId: string) => Promise<{ url: string; expiresAt: number }>
  now?: () => number
}) {
  const cache = new Map<string, { url: string; expiresAt: number }>()

  const isFresh = (entry: { expiresAt: number } | undefined) =>
    entry !== undefined && entry.expiresAt - now() > STREAM_REFRESH_MARGIN_MS

  return {
    // Síncrono: no "ended" com a tela bloqueada não dá pra esperar a rede
    peek: (trackId: string) => {
      const entry = cache.get(trackId)
      return isFresh(entry) ? (entry?.url ?? null) : null
    },
    get: async (trackId: string, { force = false } = {}) => {
      const entry = cache.get(trackId)
      if (!force && entry && isFresh(entry)) {
        return entry.url
      }
      const signed = await fetchUrl(trackId)
      cache.set(trackId, { url: signed.url, expiresAt: signed.expiresAt })
      return signed.url
    },
  }
}
