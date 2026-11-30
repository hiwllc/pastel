import { describe, expect, it, vi } from 'vitest'
import { CloudApiError, createCloudApiClient } from './api-client'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

describe('cloud api client', () => {
  it('sends the device token and JSON body', async () => {
    const fetch = vi.fn(async () => json(200, { id: 'x' }))
    const client = createCloudApiClient({
      apiUrl: 'https://api/',
      token: 'tok',
      fetch,
    })

    await client.putTrack('x', {
      title: 'T',
      artist: 'A',
      album: null,
      genre: null,
      durationMs: null,
      likedAt: null,
      lastPlayedAt: null,
    })

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api/v1/tracks/x')
    expect(init.method).toBe('PUT')
    expect((init.headers as Record<string, string>).authorization).toBe(
      'Bearer tok',
    )
  })

  it('uses the bootstrap token only for bootstrap', async () => {
    const fetch = vi.fn(async () => json(200, { token: 't', device: {} }))
    const client = createCloudApiClient({ apiUrl: 'https://api', fetch })

    await client.bootstrap('boot', 'Mac')

    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>).authorization).toBe(
      'Bearer boot',
    )
  })

  it('turns API errors into CloudApiError', async () => {
    const fetch = vi.fn(async () =>
      json(404, { error: { code: 'not_found', message: 'Sumiu' } }),
    )
    const client = createCloudApiClient({
      apiUrl: 'https://api',
      token: 't',
      fetch,
    })

    await expect(client.deleteTrack('x')).rejects.toMatchObject({
      status: 404,
      code: 'not_found',
      message: 'Sumiu',
    })
  })

  it('reports network failures', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    const client = createCloudApiClient({
      apiUrl: 'https://api',
      token: 't',
      fetch,
    })

    await expect(client.revokeDevice('d')).rejects.toBeInstanceOf(CloudApiError)
  })

  it('PUTs to the signed URL with the signed headers', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 200 }))
    const client = createCloudApiClient({
      apiUrl: 'https://api',
      token: 't',
      fetch,
    })

    await client.uploadToSignedUrl(
      {
        url: 'https://r2/obj',
        method: 'PUT',
        expiresAt: 0,
        headers: { 'content-type': 'audio/mp4' },
      },
      new Uint8Array([1]),
    )

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://r2/obj')
    expect(init.headers).toEqual({ 'content-type': 'audio/mp4' })
  })

  it('desembrulha a lista de aparelhos ({ devices })', async () => {
    const device = {
      id: 'd',
      name: 'iPhone',
      createdAt: 1,
      lastSeenAt: null,
      current: false,
    }
    const fetch = vi.fn(async () => json(200, { devices: [device] }))
    const client = createCloudApiClient({
      apiUrl: 'https://api',
      token: 't',
      fetch,
    })

    expect(await client.listDevices()).toEqual([device])
  })
})
