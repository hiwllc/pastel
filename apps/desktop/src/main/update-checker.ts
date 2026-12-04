import type { AvailableUpdate } from '../shared/update'
import { isNewerVersion } from './version'

const RELEASES_URL = 'https://github.com/hiwllc/pastel/releases'
const CHECK_INTERVAL_MS = 24 * 60 * 60_000
const REQUEST_TIMEOUT_MS = 10_000

type UpdateSettings = {
  enabled: boolean
  dismissedVersion: string | null
}

type Dependencies = {
  currentVersion: string
  fetch: typeof fetch
  readFile: () => Promise<string | null>
  writeFile: (contents: string) => Promise<void>
  // null = não há (mais) o que avisar
  notify: (update: AvailableUpdate | null) => void
  now: () => number
}

function parseSettings(raw: string | null): UpdateSettings {
  try {
    const file = JSON.parse(raw ?? '{}') as Partial<UpdateSettings> | null

    return {
      enabled: file?.enabled !== false,
      dismissedVersion:
        typeof file?.dismissedVersion === 'string'
          ? file.dismissedVersion
          : null,
    }
  } catch {
    return { enabled: true, dismissedVersion: null }
  }
}

// Só avisa que há versão nova; baixar e instalar é com a pessoa, porque a
// atualização automática no macOS exige o app assinado.
// Pergunta pelo redirecionamento de /releases/latest, e não pela API do GitHub,
// que limita a 60 consultas por hora por IP (a rede inteira de um escritório)
export async function createUpdateChecker(deps: Dependencies) {
  let settings = parseSettings(await deps.readFile())
  let latest: AvailableUpdate | null = null
  let lastCheckAt: number | null = null
  let isChecking = false

  const getAvailable = () =>
    settings.enabled && latest && latest.version !== settings.dismissedVersion
      ? latest
      : null

  const save = async (next: UpdateSettings) => {
    settings = next
    deps.notify(getAvailable())

    try {
      await deps.writeFile(JSON.stringify(next, null, 2))
    } catch (error) {
      // Sem gravar, a escolha vale só até fechar o app
      console.warn('Não foi possível gravar a opção de versões novas:', error)
    }
  }

  const fetchLatest = async (): Promise<AvailableUpdate | null> => {
    const response = await deps.fetch(`${RELEASES_URL}/latest`, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const version = response.headers
      .get('location')
      ?.match(/\/releases\/tag\/v([0-9A-Za-z.-]+)$/)?.[1]

    if (!version) {
      throw new Error(`resposta inesperada do GitHub (${response.status})`)
    }

    return isNewerVersion(version, deps.currentVersion)
      ? { version, url: `${RELEASES_URL}/tag/v${version}` }
      : null
  }

  // Chamado de hora em hora: só consulta se passou um dia da última resposta.
  // Uma falha (sem internet) não conta, então tenta de novo na hora seguinte
  const checkIfDue = async (): Promise<void> => {
    const isDue =
      lastCheckAt === null || deps.now() - lastCheckAt >= CHECK_INTERVAL_MS

    if (!settings.enabled || isChecking || !isDue) {
      return
    }

    isChecking = true

    try {
      latest = await fetchLatest()
      lastCheckAt = deps.now()
      deps.notify(getAvailable())
    } catch {
      // Ficar sem internet é normal neste app
    } finally {
      isChecking = false
    }
  }

  return {
    checkIfDue,
    getAvailable,
    isEnabled: () => settings.enabled,
    setEnabled: async (enabled: boolean): Promise<void> => {
      await save({ ...settings, enabled })
      await checkIfDue()
    },
    // Esconde o aviso até sair uma versão depois desta
    dismiss: async (): Promise<void> => {
      if (latest) {
        await save({ ...settings, dismissedVersion: latest.version })
      }
    },
  }
}

export type UpdateChecker = Awaited<ReturnType<typeof createUpdateChecker>>
