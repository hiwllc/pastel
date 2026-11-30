import { describe, expect, it, vi } from 'vitest'
import { type CloudApiClient, CloudApiError } from './api-client'
import { createCloudIpcHandlers, normalizeApiUrl } from './cloud-ipc'
import type { CloudConfigStore, StoredCloudConfig } from './config-store'
import type { CloudSyncService } from './sync-service'

describe('normalizeApiUrl', () => {
  it('adds https and strips trailing slashes', () => {
    expect(normalizeApiUrl(' pastel-api.x.workers.dev/ ')).toBe(
      'https://pastel-api.x.workers.dev',
    )
  })

  it('accepts plain http only on localhost', () => {
    expect(normalizeApiUrl('http://localhost:8787')).toBe(
      'http://localhost:8787',
    )
    expect(() => normalizeApiUrl('http://example.com')).toThrow(/https/)
  })
})

function setup(client: Partial<CloudApiClient>) {
  let saved: StoredCloudConfig | null = null
  const configStore: CloudConfigStore = {
    load: async () => saved,
    save: async (config) => {
      saved = config
    },
    clear: async () => {
      saved = null
    },
  }
  const service = {
    resume: vi.fn(async () => {}),
    reset: vi.fn(),
  } as unknown as CloudSyncService
  const createClient = vi.fn(() => client as CloudApiClient)
  const handlers = createCloudIpcHandlers({
    configStore,
    service,
    createClient,
  })
  return { handlers, service, createClient, getSaved: () => saved }
}

describe('cloud ipc handlers', () => {
  it('connects with a bootstrap token and saves the device token', async () => {
    const bootstrap = vi.fn(async () => ({
      token: 'device-token',
      device: { id: 'dev1', name: 'Mac', createdAt: 1, lastSeenAt: null },
    }))
    const { handlers, service, getSaved } = setup({ bootstrap } as never)

    const result = await handlers.connect({
      mode: 'bootstrap',
      apiUrl: 'api.test',
      deviceName: 'Mac',
      bootstrapToken: ' secret ',
    })

    expect(bootstrap).toHaveBeenCalledWith('secret', 'Mac')
    expect(result).toEqual({
      ok: true,
      connection: {
        apiUrl: 'https://api.test',
        deviceId: 'dev1',
        deviceName: 'Mac',
      },
    })
    expect(getSaved()?.token).toBe('device-token')
    expect(service.resume).toHaveBeenCalled()
  })

  it('returns a friendly error for an expired pairing code', async () => {
    const claimPairingCode = vi.fn(async () => {
      throw new CloudApiError(401, 'unauthorized', 'x')
    })
    const { handlers, getSaved } = setup({ claimPairingCode } as never)

    const result = await handlers.connect({
      mode: 'pairing',
      apiUrl: 'api.test',
      deviceName: 'Mac',
      pairingCode: '123456',
    })

    expect(result).toEqual({
      ok: false,
      error: 'Código de pareamento inválido ou expirado.',
    })
    expect(getSaved()).toBeNull()
  })

  it('revokes the device and clears local state on disconnect, even if revoke fails', async () => {
    const bootstrap = vi.fn(async () => ({
      token: 't',
      device: { id: 'dev1', name: 'Mac', createdAt: 1, lastSeenAt: null },
    }))
    const revokeDevice = vi.fn(async () => {
      throw new Error('offline')
    })
    const { handlers, service, getSaved } = setup({
      bootstrap,
      revokeDevice,
    } as never)
    await handlers.connect({
      mode: 'bootstrap',
      apiUrl: 'api.test',
      deviceName: 'Mac',
      bootstrapToken: 's',
    })

    await handlers.disconnect()

    expect(revokeDevice).toHaveBeenCalledWith('dev1')
    expect(getSaved()).toBeNull()
    expect(service.reset).toHaveBeenCalled()
  })

  it('gera código de pareamento com o token deste computador', async () => {
    const bootstrap = vi.fn(async () => ({
      token: 'device-token',
      device: { id: 'dev1', name: 'Mac', createdAt: 1, lastSeenAt: null },
    }))
    const createPairingCode = vi.fn(async () => ({
      code: 'K7MP2XQA',
      expiresAt: 99,
      pairUrl: 'https://app/pair?code=K7MP2XQA',
    }))
    const { handlers, createClient } = setup({
      bootstrap,
      createPairingCode,
    } as never)

    expect(await handlers.createPairingCode()).toEqual({
      ok: false,
      error: 'Conecte este computador à nuvem primeiro.',
    })

    await handlers.connect({
      mode: 'bootstrap',
      apiUrl: 'api.test',
      deviceName: 'Mac',
      bootstrapToken: 's',
    })
    expect(await handlers.createPairingCode()).toEqual({
      ok: true,
      code: 'K7MP2XQA',
      expiresAt: 99,
      pairUrl: 'https://app/pair?code=K7MP2XQA',
    })
    expect(createClient).toHaveBeenLastCalledWith({
      apiUrl: 'https://api.test',
      token: 'device-token',
    })
  })

  it('desconecta outro aparelho, mas nunca este computador por essa via', async () => {
    const bootstrap = vi.fn(async () => ({
      token: 't',
      device: { id: 'dev1', name: 'Mac', createdAt: 1, lastSeenAt: null },
    }))
    const revokeDevice = vi.fn(async () => {})
    const { handlers } = setup({ bootstrap, revokeDevice } as never)
    await handlers.connect({
      mode: 'bootstrap',
      apiUrl: 'api.test',
      deviceName: 'Mac',
      bootstrapToken: 's',
    })

    await handlers.revokeDevice('dev1')
    await handlers.revokeDevice('iphone')

    expect(revokeDevice).toHaveBeenCalledTimes(1)
    expect(revokeDevice).toHaveBeenCalledWith('iphone')
  })
})
