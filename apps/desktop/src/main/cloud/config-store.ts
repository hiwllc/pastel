import type { CloudConnection } from '../../shared/cloud'

export type StoredCloudConfig = CloudConnection & { token: string }

type ConfigFile = CloudConnection & {
  token: string
  // 'safe' = criptografado pelo SO (Keychain no macOS); 'plain' = fallback
  // quando o SO não oferece (ex.: Linux sem keyring)
  tokenStorage: 'safe' | 'plain'
}

type Dependencies = {
  readFile: () => Promise<string | null>
  writeFile: (contents: string) => Promise<void>
  removeFile: () => Promise<void>
  isEncryptionAvailable: () => boolean
  encrypt: (value: string) => string
  decrypt: (value: string) => string
}

// Conexão com a API guardada num JSON no userData; o token do dispositivo vai
// criptografado via safeStorage do Electron (dependências injetadas pra testar
// sem Electron)
export function createCloudConfigStore(deps: Dependencies) {
  return {
    load: async (): Promise<StoredCloudConfig | null> => {
      const raw = await deps.readFile()

      if (!raw) {
        return null
      }

      try {
        const file = JSON.parse(raw) as ConfigFile
        const token =
          file.tokenStorage === 'safe' ? deps.decrypt(file.token) : file.token

        return {
          apiUrl: file.apiUrl,
          deviceId: file.deviceId,
          deviceName: file.deviceName,
          token,
        }
      } catch {
        // Arquivo corrompido ou chave do SO mudou: trata como desconectado
        return null
      }
    },
    save: async (config: StoredCloudConfig): Promise<void> => {
      const safe = deps.isEncryptionAvailable()
      const file: ConfigFile = {
        apiUrl: config.apiUrl,
        deviceId: config.deviceId,
        deviceName: config.deviceName,
        token: safe ? deps.encrypt(config.token) : config.token,
        tokenStorage: safe ? 'safe' : 'plain',
      }
      await deps.writeFile(JSON.stringify(file, null, 2))
    },
    clear: () => deps.removeFile(),
  }
}

export type CloudConfigStore = ReturnType<typeof createCloudConfigStore>
