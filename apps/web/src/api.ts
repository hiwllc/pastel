import type {
  ActivityRequest,
  ApiError,
  DeviceTokenResponse,
  PlaylistListResponse,
  SignedUrl,
  TrackListResponse,
} from '@pastel/shared'

export class ApiRequestError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

// Aceita "pastel-api.x.workers.dev" sem esquema; https fora do localhost
export function normalizeApiUrl(raw: string): string {
  const trimmed = raw.trim()
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`
  const url = new URL(withScheme)
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)

  if (url.protocol !== 'https:' && !isLocal) {
    throw new Error('O endereço da API precisa ser https.')
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

// Cliente da apps/api no navegador. Mesmo contrato do cliente do desktop
// (apps/desktop/src/main/cloud/api-client.ts), só com o que o celular usa
export function createApiClient({
  apiUrl,
  token,
  fetch: fetchImpl = (input, init) => globalThis.fetch(input, init),
}: {
  apiUrl: string
  token?: string
  fetch?: FetchLike
}) {
  const base = apiUrl.replace(/\/+$/, '')

  async function request<T>(
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {}
    if (token) {
      headers.authorization = `Bearer ${token}`
    }
    if (init.body !== undefined) {
      headers['content-type'] = 'application/json'
    }

    let response: Response
    try {
      response = await fetchImpl(`${base}${path}`, {
        method: init.method ?? 'GET',
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      })
    } catch {
      throw new ApiRequestError(0, 'network', 'Sem conexão com a nuvem.')
    }

    if (response.status === 204) {
      return undefined as T
    }

    const text = await response.text()
    const data = text ? (JSON.parse(text) as unknown) : undefined

    if (!response.ok) {
      const error = (data as ApiError | undefined)?.error
      throw new ApiRequestError(
        response.status,
        error?.code ?? 'http_error',
        error?.message ?? `A API respondeu HTTP ${response.status}.`,
      )
    }

    return data as T
  }

  const since = (updatedSince: number | null) =>
    updatedSince === null ? '' : `?updatedSince=${updatedSince}`

  return {
    claimPairingCode: (code: string, deviceName: string) =>
      request<DeviceTokenResponse>('/v1/pairing-codes/claim', {
        method: 'POST',
        body: { code, deviceName },
      }),
    listTracks: (updatedSince: number | null = null) =>
      request<TrackListResponse>(`/v1/tracks${since(updatedSince)}`),
    listPlaylists: (updatedSince: number | null = null) =>
      request<PlaylistListResponse>(`/v1/playlists${since(updatedSince)}`),
    sendActivity: (body: ActivityRequest) =>
      request<void>('/v1/activity', { method: 'POST', body }),
    streamUrl: (trackId: string) =>
      request<SignedUrl>(`/v1/tracks/${trackId}/stream`),
    coverUrl: (trackId: string) =>
      request<SignedUrl>(`/v1/tracks/${trackId}/cover`),
    // Desconectar este celular: o token deixa de valer na API
    revokeDevice: (deviceId: string) =>
      request<void>(`/v1/devices/${deviceId}`, { method: 'DELETE' }),
  }
}

export type ApiClient = ReturnType<typeof createApiClient>

// Nome que aparece na lista de dispositivos (desktop/API): "iPhone", "Android"…
export function guessDeviceName(
  userAgent: string = navigator.userAgent,
): string {
  if (/iPhone/i.test(userAgent)) return 'iPhone'
  if (/iPad/i.test(userAgent)) return 'iPad'
  if (/Android/i.test(userAgent)) return 'Android'
  if (/Macintosh/i.test(userAgent)) return 'Mac (navegador)'
  return 'Navegador'
}
