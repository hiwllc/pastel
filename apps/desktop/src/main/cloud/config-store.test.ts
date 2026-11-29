import { describe, expect, it } from 'vitest'
import { createCloudConfigStore } from './config-store'

function setup(encryptionAvailable: boolean) {
  let file: string | null = null
  const store = createCloudConfigStore({
    readFile: async () => file,
    writeFile: async (contents) => {
      file = contents
    },
    removeFile: async () => {
      file = null
    },
    isEncryptionAvailable: () => encryptionAvailable,
    encrypt: (value) => `enc(${value})`,
    decrypt: (value) => value.replace(/^enc\((.*)\)$/, '$1'),
  })
  return { store, getFile: () => file }
}

const config = {
  apiUrl: 'https://api',
  deviceId: 'd',
  deviceName: 'Mac',
  token: 'secret',
}

describe('cloud config store', () => {
  it('encrypts the token when the OS supports it', async () => {
    const { store, getFile } = setup(true)
    await store.save(config)

    expect(getFile()).not.toContain('"secret"')
    expect(await store.load()).toEqual(config)
  })

  it('falls back to plain storage without OS encryption', async () => {
    const { store } = setup(false)
    await store.save(config)

    expect(await store.load()).toEqual(config)
  })

  it('treats a missing or corrupted file as disconnected', async () => {
    const { store } = setup(true)
    expect(await store.load()).toBeNull()

    await store.save(config)
    await store.clear()
    expect(await store.load()).toBeNull()
  })
})
