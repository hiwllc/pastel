import type {
  ActivityRequest,
  ApiError,
  CloudPlaylist,
  CloudTrack,
  DeviceListResponse,
  DeviceTokenResponse,
  PairingCodeResponse,
  PlaylistInput,
  SignedUrl,
  TrackListResponse,
  TrackMetadataInput,
  UploadKind,
} from '@pastel/shared'

export class CloudApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

type ClientOptions = {
  apiUrl: string
  token?: string
  fetch?: FetchLike
}

export type UploadTarget = SignedUrl & { key: string }

// Cliente HTTP da apps/api, usado só no processo main (o token nunca chega ao
// renderer). Tipos de entrada e saída vêm de @pastel/shared.
export function createCloudApiClient({
  apiUrl,
  token,
  fetch: fetchImpl = globalThis.fetch,
}: ClientOptions) {
  const base = apiUrl.replace(/\/+$/, '')

  async function request<T>(
    path: string,
    init: { method?: string; body?: unknown; authToken?: string } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {}
    const authToken = init.authToken ?? token

    if (authToken) {
      headers.authorization = `Bearer ${authToken}`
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
      throw new CloudApiError(
        0,
        'network',
        `Não foi possível falar com ${base}.`,
      )
    }

    if (response.status === 204) {
      return undefined as T
    }

    const text = await response.text()
    const data = text ? (JSON.parse(text) as unknown) : undefined

    if (!response.ok) {
      const error = (data as ApiError | undefined)?.error
      throw new CloudApiError(
        response.status,
        error?.code ?? 'http_error',
        error?.message ?? `A API respondeu HTTP ${response.status}.`,
      )
    }

    return data as T
  }

  return {
    bootstrap: (bootstrapToken: string, deviceName: string) =>
      request<DeviceTokenResponse>('/v1/auth/bootstrap', {
        method: 'POST',
        body: { deviceName },
        authToken: bootstrapToken,
      }),
    claimPairingCode: (code: string, deviceName: string) =>
      request<DeviceTokenResponse>('/v1/pairing-codes/claim', {
        method: 'POST',
        body: { code, deviceName },
      }),
    createPairingCode: () =>
      request<PairingCodeResponse>('/v1/pairing-codes', { method: 'POST' }),
    // A API devolve { devices }, não a lista direto
    listDevices: async () =>
      (await request<DeviceListResponse>('/v1/devices')).devices,
    revokeDevice: (deviceId: string) =>
      request<void>(`/v1/devices/${deviceId}`, { method: 'DELETE' }),
    putTrack: (trackId: string, input: TrackMetadataInput) =>
      request<CloudTrack>(`/v1/tracks/${trackId}`, {
        method: 'PUT',
        body: input,
      }),
    listTracks: (updatedSince: number | null) =>
      request<TrackListResponse>(
        `/v1/tracks${updatedSince === null ? '' : `?updatedSince=${updatedSince}`}`,
      ),
    sendActivity: (body: ActivityRequest) =>
      request<void>('/v1/activity', { method: 'POST', body }),
    putPlaylist: (playlistId: string, input: PlaylistInput) =>
      request<CloudPlaylist>(`/v1/playlists/${playlistId}`, {
        method: 'PUT',
        body: input,
      }),
    deletePlaylist: (playlistId: string) =>
      request<void>(`/v1/playlists/${playlistId}`, { method: 'DELETE' }),
    deleteTrack: (trackId: string) =>
      request<void>(`/v1/tracks/${trackId}`, { method: 'DELETE' }),
    requestUpload: (
      trackId: string,
      body: { kind: UploadKind; contentType: string; sizeBytes: number },
    ) =>
      request<UploadTarget>(`/v1/tracks/${trackId}/uploads`, {
        method: 'POST',
        body,
      }),
    completeUpload: (
      trackId: string,
      body: { kind: UploadKind; key: string },
    ) =>
      request<CloudTrack>(`/v1/tracks/${trackId}/uploads/complete`, {
        method: 'POST',
        body,
      }),
    // PUT direto no storage (R2), fora da API: usa os headers da assinatura
    uploadToSignedUrl: async (target: SignedUrl, body: Uint8Array) => {
      let response: Response
      try {
        response = await fetchImpl(target.url, {
          method: 'PUT',
          headers: target.headers,
          body: body as unknown as BodyInit,
        })
      } catch {
        throw new CloudApiError(
          0,
          'network',
          'O envio do arquivo pro storage falhou.',
        )
      }

      if (!response.ok) {
        throw new CloudApiError(
          response.status,
          'storage_error',
          `O storage recusou o arquivo (HTTP ${response.status}).`,
        )
      }
    },
  }
}

export type CloudApiClient = ReturnType<typeof createCloudApiClient>
