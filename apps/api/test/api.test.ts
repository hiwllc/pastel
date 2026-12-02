import type {
  CloudPlaylist,
  CloudTrack,
  DeviceTokenResponse,
  PairingCodeResponse,
  PlaylistListResponse,
  SignedUrl,
  TrackActivity,
  TrackListResponse,
} from '@pastel/shared'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'
import type { Bindings } from '../src/env'
import { createTestEnv } from './fakes'

const TRACK_A = 'a'.repeat(64)
const TRACK_B = 'b'.repeat(64)

function setup(overrides: Partial<Bindings> = {}) {
  let clock = 1_800_000_000_000
  const app = createApp({ now: () => clock })
  const { env, sqlite, objects } = createTestEnv(overrides)

  const call = (path: string, init: RequestInit & { token?: string } = {}) => {
    const headers = new Headers(init.headers)
    if (init.token) headers.set('authorization', `Bearer ${init.token}`)
    if (init.body && !headers.has('content-type'))
      headers.set('content-type', 'application/json')
    return app.request(`http://api.test${path}`, { ...init, headers }, env)
  }

  const json = (body: unknown) => JSON.stringify(body)

  const bootstrap = async (deviceName = 'Mac') => {
    const response = await call('/v1/auth/bootstrap', {
      method: 'POST',
      token: 'bootstrap-secret',
      body: json({ deviceName }),
    })
    expect(response.status).toBe(201)
    return (await response.json()) as DeviceTokenResponse
  }

  const putTrack = async (token: string, id = TRACK_A, body: object = {}) =>
    call(`/v1/tracks/${id}`, {
      method: 'PUT',
      token,
      body: json({
        title: 'Letting Go',
        artist: 'Above & Beyond',
        genre: 'Trance',
        ...body,
      }),
    })

  return {
    app,
    env,
    sqlite,
    objects,
    call,
    json,
    bootstrap,
    putTrack,
    advance: (ms: number) => {
      clock += ms
    },
  }
}

describe('saúde e erros', () => {
  it('responde /health e devolve 404 em JSON pra rota desconhecida', async () => {
    const { call } = setup()
    expect(await (await call('/health')).json()).toEqual({ ok: true })

    const response = await call('/nada')
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({
      error: { code: 'not_found' },
    })
  })
})

describe('bootstrap e autenticação', () => {
  it('recusa bootstrap sem o token certo', async () => {
    const { call, json } = setup()
    const response = await call('/v1/auth/bootstrap', {
      method: 'POST',
      token: 'errado',
      body: json({ deviceName: 'Mac' }),
    })
    expect(response.status).toBe(401)
  })

  it('recusa bootstrap quando o BOOTSTRAP_TOKEN não está configurado', async () => {
    const { call, json } = setup({ BOOTSTRAP_TOKEN: undefined })
    const response = await call('/v1/auth/bootstrap', {
      method: 'POST',
      token: 'qualquer',
      body: json({ deviceName: 'Mac' }),
    })
    expect(response.status).toBe(401)
  })

  it('cria o dono no primeiro bootstrap e reaproveita nos seguintes', async () => {
    const { bootstrap, call, sqlite } = setup()
    const mac = await bootstrap('Mac')
    await bootstrap('Mac de novo')

    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({
      n: 1,
    })

    const response = await call('/v1/devices', { token: mac.token })
    const { devices } = (await response.json()) as {
      devices: Array<{ name: string; current: boolean }>
    }
    expect(devices.map((device) => [device.name, device.current])).toEqual([
      ['Mac', true],
      ['Mac de novo', false],
    ])
  })

  it('guarda só o hash do token', async () => {
    const { bootstrap, sqlite } = setup()
    const { token } = await bootstrap()
    const row = sqlite.prepare('SELECT token_hash FROM devices').get() as {
      token_hash: string
    }
    expect(row.token_hash).not.toContain(token)
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('exige token válido e não revogado', async () => {
    const { bootstrap, call } = setup()
    expect((await call('/v1/tracks')).status).toBe(401)
    expect((await call('/v1/tracks', { token: 'inventado' })).status).toBe(401)

    const { token, device } = await bootstrap()
    expect((await call('/v1/tracks', { token })).status).toBe(200)

    const revoke = await call(`/v1/devices/${device.id}`, {
      method: 'DELETE',
      token,
    })
    expect(revoke.status).toBe(204)
    expect((await call('/v1/tracks', { token })).status).toBe(401)
  })
})

describe('pareamento', () => {
  it('troca o código por um token de um dispositivo novo do mesmo usuário', async () => {
    const { bootstrap, call, json } = setup()
    const mac = await bootstrap()

    const created = await call('/v1/pairing-codes', {
      method: 'POST',
      token: mac.token,
    })
    expect(created.status).toBe(201)
    const { code } = (await created.json()) as PairingCodeResponse
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/)

    // Aceita o código digitado em minúsculas e com espaço
    const typed = `${code.slice(0, 4).toLowerCase()} ${code.slice(4)}`
    const claimed = await call('/v1/pairing-codes/claim', {
      method: 'POST',
      body: json({ code: typed, deviceName: 'iPhone' }),
    })
    expect(claimed.status).toBe(201)
    const phone = (await claimed.json()) as DeviceTokenResponse

    await call(`/v1/tracks/${TRACK_A}`, {
      method: 'PUT',
      token: mac.token,
      body: json({ title: 'Faixa', artist: 'Artista' }),
    })
    const list = (await (
      await call('/v1/tracks', { token: phone.token })
    ).json()) as TrackListResponse
    expect(list.tracks.map((track) => track.id)).toEqual([TRACK_A])
  })

  it('monta o link do QR quando a API sabe o endereço do app do celular', async () => {
    const withApp = setup({ WEB_APP_URL: 'https://pastel-app.pages.dev/' })
    const mac = await withApp.bootstrap()
    const response = (await (
      await withApp.call('/v1/pairing-codes', {
        method: 'POST',
        token: mac.token,
      })
    ).json()) as PairingCodeResponse

    const url = new URL(response.pairUrl as string)
    expect(url.origin + url.pathname).toBe('https://pastel-app.pages.dev/pair')
    expect(url.searchParams.get('code')).toBe(response.code)
    expect(url.searchParams.get('api')).toBe('http://api.test')

    const withoutApp = setup()
    const other = await withoutApp.bootstrap()
    const plain = (await (
      await withoutApp.call('/v1/pairing-codes', {
        method: 'POST',
        token: other.token,
      })
    ).json()) as PairingCodeResponse
    expect(plain.pairUrl).toBeNull()
  })

  it('código é de uso único', async () => {
    const { bootstrap, call, json } = setup()
    const mac = await bootstrap()
    const { code } = (await (
      await call('/v1/pairing-codes', { method: 'POST', token: mac.token })
    ).json()) as PairingCodeResponse

    const claim = () =>
      call('/v1/pairing-codes/claim', {
        method: 'POST',
        body: json({ code, deviceName: 'iPhone' }),
      })
    expect((await claim()).status).toBe(201)
    expect((await claim()).status).toBe(401)
  })

  it('código expira em 10 minutos', async () => {
    const { bootstrap, call, json, advance } = setup()
    const mac = await bootstrap()
    const { code } = (await (
      await call('/v1/pairing-codes', { method: 'POST', token: mac.token })
    ).json()) as PairingCodeResponse

    advance(10 * 60 * 1000 + 1)
    const response = await call('/v1/pairing-codes/claim', {
      method: 'POST',
      body: json({ code, deviceName: 'iPhone' }),
    })
    expect(response.status).toBe(401)
  })
})

describe('faixas', () => {
  it('rejeita id que não é SHA-256 e metadados inválidos', async () => {
    const { bootstrap, call, json } = setup()
    const { token } = await bootstrap()

    expect(
      (await call('/v1/tracks/123', { method: 'PUT', token, body: json({}) }))
        .status,
    ).toBe(404)

    const invalid = await call(`/v1/tracks/${TRACK_A}`, {
      method: 'PUT',
      token,
      body: json({ title: '', artist: 'X' }),
    })
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({
      error: { code: 'invalid_request' },
    })
  })

  it('cria, atualiza mantendo campos não enviados e lista', async () => {
    const { bootstrap, call, putTrack } = setup()
    const { token } = await bootstrap()

    const created = (await (
      await putTrack(token, TRACK_A, { likedAt: 123 })
    ).json()) as CloudTrack
    expect(created).toMatchObject({
      id: TRACK_A,
      likedAt: 123,
      hasAudio: false,
    })

    // likedAt ausente = mantém; genre null = limpa
    const updated = (await (
      await putTrack(token, TRACK_A, {
        title: 'Letting Go (Original Mix)',
        genre: null,
      })
    ).json()) as CloudTrack
    expect(updated).toMatchObject({
      title: 'Letting Go (Original Mix)',
      likedAt: 123,
      genre: null,
    })

    const list = (await (
      await call('/v1/tracks', { token })
    ).json()) as TrackListResponse
    expect(list.tracks).toHaveLength(1)
  })

  it('sync com updatedSince traz as removidas; a lista normal não', async () => {
    const { bootstrap, call, putTrack, advance } = setup()
    const { token } = await bootstrap()
    await putTrack(token, TRACK_A)
    await putTrack(token, TRACK_B)
    const first = (await (
      await call('/v1/tracks', { token })
    ).json()) as TrackListResponse

    advance(1000)
    expect(
      (await call(`/v1/tracks/${TRACK_B}`, { method: 'DELETE', token })).status,
    ).toBe(204)

    const normal = (await (
      await call('/v1/tracks', { token })
    ).json()) as TrackListResponse
    expect(normal.tracks.map((track) => track.id)).toEqual([TRACK_A])

    const sync = (await (
      await call(`/v1/tracks?updatedSince=${first.serverTime}`, { token })
    ).json()) as TrackListResponse
    expect(sync.tracks).toEqual([
      expect.objectContaining({ id: TRACK_B, deletedAt: expect.any(Number) }),
    ])
  })
})

describe('curtidas e histórico', () => {
  const START = 1_800_000_000_000

  async function withTrack() {
    const context = setup()
    const { token } = await context.bootstrap()
    await context.putTrack(token)
    return {
      ...context,
      token,
      send: (activities: Array<TrackActivity>, as = token) =>
        context.call('/v1/activity', {
          method: 'POST',
          token: as,
          body: context.json({ activities }),
        }),
      read: async () =>
        (await (
          await context.call(`/v1/tracks/${TRACK_A}`, { token })
        ).json()) as CloudTrack,
    }
  }

  it('a mudança mais recente vence, mesmo chegando fora de ordem', async () => {
    const { send, read, advance } = await withTrack()
    advance(10_000)

    const unlike = { likedAt: null, changedAt: START + 5000 }
    const like = { likedAt: START + 1000, changedAt: START + 1000 }
    expect((await send([{ trackId: TRACK_A, liked: unlike }])).status).toBe(204)
    await send([{ trackId: TRACK_A, liked: like }])

    expect(await read()).toMatchObject({
      likedAt: null,
      likedChangedAt: START + 5000,
    })
  })

  it('guarda a reprodução mais recente e aparece no sync incremental', async () => {
    const { send, call, token, advance } = await withTrack()
    advance(10_000)
    await send([{ trackId: TRACK_A, lastPlayedAt: START + 9000 }])
    await send([{ trackId: TRACK_A, lastPlayedAt: START + 2000 }])

    const { tracks } = (await (
      await call(`/v1/tracks?updatedSince=${START}`, { token })
    ).json()) as TrackListResponse
    expect(tracks).toMatchObject([
      { id: TRACK_A, lastPlayedAt: START + 9000, updatedAt: START + 10_000 },
    ])
  })

  it('relógio adiantado vale como agora; faixa inexistente é ignorada', async () => {
    const { send, read } = await withTrack()
    const response = await send([
      { trackId: TRACK_B, lastPlayedAt: START },
      {
        trackId: TRACK_A,
        liked: { likedAt: START, changedAt: START + 999_999_999 },
        lastPlayedAt: START + 999_999_999,
      },
    ])
    expect(response.status).toBe(204)
    expect(await read()).toMatchObject({
      likedChangedAt: START,
      lastPlayedAt: START,
    })
  })

  it('reenviar a faixa não desfaz curtida nem reprodução mais nova', async () => {
    const { send, read, putTrack, token, advance } = await withTrack()
    advance(10_000)
    await send([
      {
        trackId: TRACK_A,
        liked: { likedAt: START + 5000, changedAt: START + 5000 },
        lastPlayedAt: START + 5000,
      },
    ])
    const expected = { likedAt: START + 5000, lastPlayedAt: START + 5000 }

    // Desktop antigo (sem likedChangedAt) e desktop com uma mudança mais velha
    await putTrack(token, TRACK_A, { likedAt: null, lastPlayedAt: null })
    expect(await read()).toMatchObject(expected)
    await putTrack(token, TRACK_A, {
      likedAt: null,
      likedChangedAt: START + 1000,
      lastPlayedAt: START + 1000,
    })
    expect(await read()).toMatchObject(expected)

    await putTrack(token, TRACK_A, {
      likedAt: null,
      likedChangedAt: START + 6000,
    })
    expect((await read()).likedAt).toBeNull()
  })

  it('recusa lote grande demais e id inválido', async () => {
    const { send } = await withTrack()
    const many = Array.from({ length: 101 }, () => ({ trackId: TRACK_A }))
    expect((await send(many)).status).toBe(400)
    expect((await send([{ trackId: 'x' }])).status).toBe(400)
  })

  it('um usuário não mexe na faixa do outro', async () => {
    const { send, read, sqlite } = await withTrack()
    sqlite.exec("INSERT INTO users (id, created_at) VALUES ('outro', 1)")
    sqlite.exec("UPDATE devices SET user_id = 'outro'")
    await send([{ trackId: TRACK_A, lastPlayedAt: START }])
    sqlite.exec(
      "UPDATE devices SET user_id = (SELECT id FROM users WHERE id != 'outro')",
    )
    expect((await read()).lastPlayedAt).toBeNull()
  })
})

describe('upload e streaming (R2)', () => {
  it('gera URL de upload assinada no prefixo do usuário', async () => {
    const { bootstrap, call, json, putTrack, sqlite } = setup()
    const { token } = await bootstrap()
    await putTrack(token)
    const { id: userId } = sqlite.prepare('SELECT id FROM users').get() as {
      id: string
    }

    const response = await call(`/v1/tracks/${TRACK_A}/uploads`, {
      method: 'POST',
      token,
      body: json({
        kind: 'audio',
        contentType: 'audio/mp4',
        sizeBytes: 9_000_000,
      }),
    })
    expect(response.status).toBe(201)
    const signed = (await response.json()) as SignedUrl & { key: string }

    expect(signed.key).toBe(`users/${userId}/tracks/${TRACK_A}.m4a`)
    const url = new URL(signed.url)
    expect(url.host).toBe('account123.r2.cloudflarestorage.com')
    expect(url.pathname).toBe(`/pastel-media/${signed.key}`)
    expect(url.searchParams.get('X-Amz-Expires')).toBe('1800')
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/)
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain(
      'content-type',
    )
    expect(signed.headers).toEqual({ 'content-type': 'audio/mp4' })
  })

  it('recusa tipo não aceito, arquivo grande e faixa inexistente', async () => {
    const { bootstrap, call, json, putTrack } = setup()
    const { token } = await bootstrap()
    await putTrack(token)
    const upload = (id: string, body: object) =>
      call(`/v1/tracks/${id}/uploads`, {
        method: 'POST',
        token,
        body: json(body),
      })

    expect(
      (
        await upload(TRACK_A, {
          kind: 'audio',
          contentType: 'audio/aiff',
          sizeBytes: 10,
        })
      ).status,
    ).toBe(415)
    expect(
      (
        await upload(TRACK_A, {
          kind: 'cover',
          contentType: 'image/jpeg',
          sizeBytes: 5_000_000,
        })
      ).status,
    ).toBe(413)
    expect(
      (
        await upload(TRACK_B, {
          kind: 'audio',
          contentType: 'audio/mp4',
          sizeBytes: 10,
        })
      ).status,
    ).toBe(404)
  })

  it('confirma o upload só depois que o arquivo chegou, e então gera URL de streaming', async () => {
    const { bootstrap, call, json, putTrack, objects } = setup()
    const { token } = await bootstrap()
    await putTrack(token)

    const { key } = (await (
      await call(`/v1/tracks/${TRACK_A}/uploads`, {
        method: 'POST',
        token,
        body: json({ kind: 'audio', contentType: 'audio/mp4', sizeBytes: 4 }),
      })
    ).json()) as { key: string }
    const complete = () =>
      call(`/v1/tracks/${TRACK_A}/uploads/complete`, {
        method: 'POST',
        token,
        body: json({ kind: 'audio', key }),
      })

    expect((await call(`/v1/tracks/${TRACK_A}/stream`, { token })).status).toBe(
      404,
    )
    expect((await complete()).status).toBe(409)

    objects.set(key, {
      data: new Uint8Array([1, 2, 3, 4]),
      contentType: 'audio/mp4',
    })
    const done = (await (await complete()).json()) as CloudTrack
    expect(done).toMatchObject({ hasAudio: true, sizeBytes: 4 })

    const stream = (await (
      await call(`/v1/tracks/${TRACK_A}/stream`, { token })
    ).json()) as SignedUrl
    expect(stream.method).toBe('GET')
    expect(new URL(stream.url).pathname).toBe(`/pastel-media/${key}`)
    expect(new URL(stream.url).searchParams.get('X-Amz-Expires')).toBe('21600')
  })

  it('remover a faixa apaga os arquivos do storage', async () => {
    const { bootstrap, call, json, putTrack, objects } = setup()
    const { token } = await bootstrap()
    await putTrack(token)
    const { key } = (await (
      await call(`/v1/tracks/${TRACK_A}/uploads`, {
        method: 'POST',
        token,
        body: json({ kind: 'audio', contentType: 'audio/mp4', sizeBytes: 4 }),
      })
    ).json()) as { key: string }
    objects.set(key, { data: new Uint8Array([1, 2, 3, 4]) })
    await call(`/v1/tracks/${TRACK_A}/uploads/complete`, {
      method: 'POST',
      token,
      body: json({ kind: 'audio', key }),
    })

    await call(`/v1/tracks/${TRACK_A}`, { method: 'DELETE', token })
    expect(objects.has(key)).toBe(false)
  })
})

describe('isolamento entre usuários', () => {
  it('um usuário não enxerga nem confirma upload em faixa de outro', async () => {
    const { bootstrap, call, json, putTrack, sqlite, objects } = setup()
    const owner = await bootstrap()
    await putTrack(owner.token)
    const { id: ownerId } = sqlite.prepare('SELECT id FROM users').get() as {
      id: string
    }

    // Segundo usuário criado direto no banco (o cadastro multi-usuário vem depois)
    sqlite
      .prepare('INSERT INTO users (id, created_at) VALUES (?, ?)')
      .run('user-b', 2)
    const { sha256Hex } = await import('../src/crypto')
    sqlite
      .prepare(
        'INSERT INTO devices (user_id, id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run('user-b', 'device-b', 'Intruso', await sha256Hex('token-b'), 2)

    const intruder = { token: 'token-b' }
    expect((await call(`/v1/tracks/${TRACK_A}`, intruder)).status).toBe(404)
    const list = (await (
      await call('/v1/tracks', intruder)
    ).json()) as TrackListResponse
    expect(list.tracks).toEqual([])

    // Mesmo criando uma faixa com o mesmo hash, não consegue apontar pro arquivo do dono
    await putTrack('token-b')
    const ownerKey = `users/${ownerId}/tracks/${TRACK_A}.m4a`
    objects.set(ownerKey, { data: new Uint8Array([1]) })
    const hijack = await call(`/v1/tracks/${TRACK_A}/uploads/complete`, {
      method: 'POST',
      ...intruder,
      body: json({ kind: 'audio', key: ownerKey }),
    })
    expect(hijack.status).toBe(400)
  })
})

describe('storage local (wrangler dev)', () => {
  it('responde CORS pro app do celular baixar o áudio, como o bucket R2', async () => {
    const { call } = setup({
      STORAGE_MODE: 'local',
      ALLOWED_ORIGINS: 'https://app.test',
    })

    const preflight = await call('/dev-storage/users/x/tracks/y.m4a', {
      method: 'OPTIONS',
      headers: {
        origin: 'https://app.test',
        'access-control-request-method': 'GET',
      },
    })
    expect(preflight.headers.get('access-control-allow-origin')).toBe(
      'https://app.test',
    )

    const other = await call('/dev-storage/users/x/tracks/y.m4a', {
      method: 'OPTIONS',
      headers: {
        origin: 'https://outro.test',
        'access-control-request-method': 'GET',
      },
    })
    expect(other.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('faz upload e streaming com Range pelas rotas /dev-storage', async () => {
    const { bootstrap, call, json, putTrack, objects } = setup({
      STORAGE_MODE: 'local',
    })
    const { token } = await bootstrap()
    await putTrack(token)

    const upload = (await (
      await call(`/v1/tracks/${TRACK_A}/uploads`, {
        method: 'POST',
        token,
        body: json({ kind: 'audio', contentType: 'audio/mp4', sizeBytes: 10 }),
      })
    ).json()) as SignedUrl & { key: string }
    expect(new URL(upload.url).pathname).toBe(`/dev-storage/${upload.key}`)

    const uploadPath = upload.url.replace('http://api.test', '')
    const put = await call(uploadPath, {
      method: 'PUT',
      headers: upload.headers,
      body: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
    })
    expect(put.status).toBe(200)
    expect(objects.get(upload.key)?.data.byteLength).toBe(10)

    await call(`/v1/tracks/${TRACK_A}/uploads/complete`, {
      method: 'POST',
      token,
      body: json({ kind: 'audio', key: upload.key }),
    })
    const stream = (await (
      await call(`/v1/tracks/${TRACK_A}/stream`, { token })
    ).json()) as SignedUrl
    const streamPath = stream.url.replace('http://api.test', '')

    const partial = await call(streamPath, { headers: { range: 'bytes=2-5' } })
    expect(partial.status).toBe(206)
    expect(partial.headers.get('content-range')).toBe('bytes 2-5/10')
    expect([...new Uint8Array(await partial.arrayBuffer())]).toEqual([
      2, 3, 4, 5,
    ])

    const whole = await call(streamPath)
    expect(whole.status).toBe(200)
    expect(whole.headers.get('content-type')).toBe('audio/mp4')
  })

  it('recusa assinatura adulterada ou expirada, e não existe em modo r2', async () => {
    const local = setup({ STORAGE_MODE: 'local' })
    const { token } = await local.bootstrap()
    await local.putTrack(token)
    const upload = (await (
      await local.call(`/v1/tracks/${TRACK_A}/uploads`, {
        method: 'POST',
        token,
        body: local.json({
          kind: 'audio',
          contentType: 'audio/mp4',
          sizeBytes: 1,
        }),
      })
    ).json()) as SignedUrl
    const path = upload.url.replace('http://api.test', '')

    const tampered = path.replace(/signature=[0-9a-f]/, 'signature=x')
    expect(
      (await local.call(tampered, { method: 'PUT', body: 'x' })).status,
    ).toBe(401)
    // URL de PUT não serve pra GET
    expect((await local.call(path)).status).toBe(401)

    local.advance(31 * 60 * 1000)
    expect((await local.call(path, { method: 'PUT', body: 'x' })).status).toBe(
      401,
    )

    const remote = setup()
    expect((await remote.call('/dev-storage/qualquer')).status).toBe(404)
  })
})

describe('playlists', () => {
  const PLAYLIST = '5f1c2b0e-8a4d-4c1e-9b7a-2d3e4f5a6b7c'
  const TRACK_C = 'c'.repeat(64)

  const putPlaylist = (
    call: ReturnType<typeof setup>['call'],
    token: string,
    body: object,
    id = PLAYLIST,
  ) =>
    call(`/v1/playlists/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(body),
    })

  it('cria e substitui a playlist inteira, mantendo a ordem', async () => {
    const { call, bootstrap, advance } = setup()
    const { token } = await bootstrap()

    const created = await putPlaylist(call, token, {
      name: 'Trance',
      trackIds: [TRACK_B, TRACK_A],
    })
    expect(created.status).toBe(200)
    const first = (await created.json()) as CloudPlaylist
    expect(first).toMatchObject({
      id: PLAYLIST,
      name: 'Trance',
      trackIds: [TRACK_B, TRACK_A],
      deletedAt: null,
    })

    advance(1000)
    const replaced = (await (
      await putPlaylist(call, token, {
        name: 'Trance 2026',
        trackIds: [TRACK_A, TRACK_C],
      })
    ).json()) as CloudPlaylist
    expect(replaced.trackIds).toEqual([TRACK_A, TRACK_C])
    expect(replaced.name).toBe('Trance 2026')
    expect(replaced.createdAt).toBe(first.createdAt)
    expect(replaced.updatedAt).toBe(first.updatedAt + 1000)

    const fetched = await call(`/v1/playlists/${PLAYLIST}`, { token })
    expect(((await fetched.json()) as CloudPlaylist).trackIds).toEqual([
      TRACK_A,
      TRACK_C,
    ])
  })

  it('aceita playlist grande (vários INSERTs no mesmo batch)', async () => {
    const { call, bootstrap } = setup()
    const { token } = await bootstrap()
    const trackIds = Array.from({ length: 45 }, (_, index) =>
      index.toString(16).padStart(64, '0'),
    )

    const response = await putPlaylist(call, token, {
      name: 'Grande',
      trackIds,
    })
    expect(((await response.json()) as CloudPlaylist).trackIds).toEqual(
      trackIds,
    )
  })

  it('recusa id de faixa inválido, faixa repetida e id de playlist inválido', async () => {
    const { call, bootstrap } = setup()
    const { token } = await bootstrap()

    const invalidTrack = await putPlaylist(call, token, {
      name: 'X',
      trackIds: ['nope'],
    })
    expect(invalidTrack.status).toBe(400)

    const repeated = await putPlaylist(call, token, {
      name: 'X',
      trackIds: [TRACK_A, TRACK_A],
    })
    expect(repeated.status).toBe(400)

    const badId = await putPlaylist(
      call,
      token,
      { name: 'X', trackIds: [] },
      'abc',
    )
    expect(badId.status).toBe(404)
  })

  it('lista as ativas e, com updatedSince, inclui as removidas', async () => {
    const { call, bootstrap, advance } = setup()
    const { token } = await bootstrap()
    const OTHER = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'

    await putPlaylist(call, token, { name: 'B', trackIds: [TRACK_A] })
    await putPlaylist(call, token, { name: 'A', trackIds: [] }, OTHER)
    const { serverTime } = (await (
      await call('/v1/playlists', { token })
    ).json()) as PlaylistListResponse

    advance(1000)
    const removed = await call(`/v1/playlists/${PLAYLIST}`, {
      method: 'DELETE',
      token,
    })
    expect(removed.status).toBe(204)

    const active = (await (
      await call('/v1/playlists', { token })
    ).json()) as PlaylistListResponse
    expect(active.playlists.map((playlist) => playlist.name)).toEqual(['A'])

    const changes = (await (
      await call(`/v1/playlists?updatedSince=${serverTime}`, { token })
    ).json()) as PlaylistListResponse
    expect(changes.playlists).toEqual([
      expect.objectContaining({
        id: PLAYLIST,
        trackIds: [],
        deletedAt: expect.any(Number),
      }),
    ])

    expect((await call(`/v1/playlists/${PLAYLIST}`, { token })).status).toBe(
      404,
    )
  })

  it('PUT numa playlist removida a recria', async () => {
    const { call, bootstrap } = setup()
    const { token } = await bootstrap()
    await putPlaylist(call, token, { name: 'Volta', trackIds: [TRACK_A] })
    await call(`/v1/playlists/${PLAYLIST}`, { method: 'DELETE', token })

    const revived = (await (
      await putPlaylist(call, token, { name: 'Volta', trackIds: [TRACK_B] })
    ).json()) as CloudPlaylist
    expect(revived).toMatchObject({ deletedAt: null, trackIds: [TRACK_B] })
  })

  it('um usuário não lê, não apaga nem sobrescreve a playlist do outro', async () => {
    const { call, bootstrap, sqlite } = setup()
    const owner = await bootstrap()
    await putPlaylist(call, owner.token, { name: 'Minha', trackIds: [TRACK_A] })

    sqlite
      .prepare('INSERT INTO users (id, created_at) VALUES (?, ?)')
      .run('user-b', 2)
    const { sha256Hex } = await import('../src/crypto')
    sqlite
      .prepare(
        'INSERT INTO devices (user_id, id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run('user-b', 'device-b', 'Intruso', await sha256Hex('token-b'), 2)
    const token = 'token-b'

    expect((await call(`/v1/playlists/${PLAYLIST}`, { token })).status).toBe(
      404,
    )
    expect(
      (
        (await (
          await call('/v1/playlists', { token })
        ).json()) as PlaylistListResponse
      ).playlists,
    ).toEqual([])
    expect(
      (await call(`/v1/playlists/${PLAYLIST}`, { method: 'DELETE', token }))
        .status,
    ).toBe(404)

    // Mesmo UUID cria uma playlist SEPARADA do intruso; a do dono fica intacta
    await putPlaylist(call, token, { name: 'Invasão', trackIds: [] })
    const ownerView = (await (
      await call(`/v1/playlists/${PLAYLIST}`, { token: owner.token })
    ).json()) as CloudPlaylist
    expect(ownerView).toMatchObject({ name: 'Minha', trackIds: [TRACK_A] })
  })
})
