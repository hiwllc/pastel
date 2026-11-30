import { describe, expect, it, vi } from 'vitest'
import {
  ApiRequestError,
  createApiClient,
  guessDeviceName,
  normalizeApiUrl,
} from './api'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status })

describe('normalizeApiUrl', () => {
  it('aceita sem esquema e tira a barra do fim', () => {
    expect(normalizeApiUrl(' pastel-api.x.workers.dev/ ')).toBe(
      'https://pastel-api.x.workers.dev',
    )
  })

  it('aceita http só no localhost', () => {
    expect(normalizeApiUrl('http://localhost:8787')).toBe(
      'http://localhost:8787',
    )
    expect(() => normalizeApiUrl('http://example.com')).toThrow(/https/)
  })
})

describe('cliente da API', () => {
  it('resgata o código sem token e manda o nome do aparelho', async () => {
    const fetch = vi.fn(async () =>
      json(201, { token: 't', device: { id: 'd', name: 'iPhone' } }),
    )
    const client = createApiClient({ apiUrl: 'https://api.test', fetch })

    await client.claimPairingCode('K7MP2XQA', 'iPhone')

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.test/v1/pairing-codes/claim')
    expect(JSON.parse(init.body as string)).toEqual({
      code: 'K7MP2XQA',
      deviceName: 'iPhone',
    })
    expect(
      (init.headers as Record<string, string>).authorization,
    ).toBeUndefined()
  })

  it('lista com updatedSince e manda o token', async () => {
    const fetch = vi.fn(async () => json(200, { tracks: [], serverTime: 5 }))
    const client = createApiClient({
      apiUrl: 'https://api.test/',
      token: 'tok',
      fetch,
    })

    await client.listTracks(1234)

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.test/v1/tracks?updatedSince=1234')
    expect((init.headers as Record<string, string>).authorization).toBe(
      'Bearer tok',
    )
  })

  it('transforma erros da API e da rede em ApiRequestError', async () => {
    const failing = createApiClient({
      apiUrl: 'https://api.test',
      fetch: async () =>
        json(401, { error: { code: 'unauthorized', message: 'nope' } }),
    })
    await expect(failing.listTracks()).rejects.toMatchObject({
      status: 401,
      code: 'unauthorized',
    })

    const offline = createApiClient({
      apiUrl: 'https://api.test',
      fetch: async () => {
        throw new TypeError('Failed to fetch')
      },
    })
    await expect(offline.listPlaylists()).rejects.toBeInstanceOf(
      ApiRequestError,
    )
  })
})

describe('guessDeviceName', () => {
  it('reconhece iPhone e Android', () => {
    expect(
      guessDeviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'),
    ).toBe('iPhone')
    expect(guessDeviceName('Mozilla/5.0 (Linux; Android 15; Pixel 9)')).toBe(
      'Android',
    )
  })
})
