import { describe, expect, it, vi } from 'vitest'
import { createUpdateChecker } from './update-checker'

const HOUR = 60 * 60_000
const RELEASES = 'https://github.com/hiwllc/pastel/releases'
const BETA_9 = { version: '0.1.0-beta.9', url: `${RELEASES}/tag/v0.1.0-beta.9` }

function redirectTo(version: string) {
  return new Response(null, {
    status: 302,
    headers: { location: `${RELEASES}/tag/v${version}` },
  })
}

async function setup(file: string | null = null) {
  const state = { file, now: 0 }
  const fetch = vi.fn(async () => redirectTo('0.1.0-beta.9'))
  const notify = vi.fn()
  const create = () =>
    createUpdateChecker({
      currentVersion: '0.1.0-beta.8',
      fetch,
      readFile: async () => state.file,
      writeFile: async (contents) => {
        state.file = contents
      },
      notify,
      now: () => state.now,
    })

  return { checker: await create(), create, fetch, notify, state }
}

describe('update checker', () => {
  it('avisa quando há versão mais nova', async () => {
    const { checker, fetch, notify } = await setup()

    await checker.checkIfDue()

    expect(fetch).toHaveBeenCalledWith(
      `${RELEASES}/latest`,
      expect.objectContaining({ method: 'HEAD', redirect: 'manual' }),
    )
    expect(checker.getAvailable()).toEqual(BETA_9)
    expect(notify).toHaveBeenLastCalledWith(BETA_9)
  })

  it.each([
    '0.1.0-beta.8',
    '0.1.0-beta.7',
  ])('não avisa se a última publicada é a %s', async (version) => {
    const { checker, fetch } = await setup()
    fetch.mockResolvedValue(redirectTo(version))

    await checker.checkIfDue()

    expect(checker.getAvailable()).toBeNull()
  })

  it('consulta uma vez por dia', async () => {
    const { checker, fetch, state } = await setup()

    await checker.checkIfDue()
    state.now = 23 * HOUR
    await checker.checkIfDue()
    expect(fetch).toHaveBeenCalledTimes(1)

    state.now = 24 * HOUR
    await checker.checkIfDue()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('sem internet não avisa nada e tenta de novo na próxima', async () => {
    const { checker, fetch, notify, state } = await setup()
    fetch.mockRejectedValueOnce(new TypeError('fetch failed'))

    await checker.checkIfDue()
    expect(checker.getAvailable()).toBeNull()
    expect(notify).not.toHaveBeenCalled()

    state.now = HOUR
    await checker.checkIfDue()
    expect(checker.getAvailable()).toEqual(BETA_9)
  })

  it('uma falha depois não apaga o aviso que já existia', async () => {
    const { checker, fetch, state } = await setup()
    await checker.checkIfDue()

    fetch.mockResolvedValueOnce(new Response(null, { status: 503 }))
    state.now = 24 * HOUR
    await checker.checkIfDue()

    expect(checker.getAvailable()).toEqual(BETA_9)
  })

  it('"Agora não" esconde só aquela versão, mesmo depois de reabrir', async () => {
    const { checker, create, fetch, notify } = await setup()
    await checker.checkIfDue()
    await checker.dismiss()
    expect(notify).toHaveBeenLastCalledWith(null)

    const reopened = await create()
    await reopened.checkIfDue()
    expect(reopened.getAvailable()).toBeNull()

    fetch.mockResolvedValue(redirectTo('0.1.0-beta.10'))
    const later = await create()
    await later.checkIfDue()
    expect(later.getAvailable()?.version).toBe('0.1.0-beta.10')
  })

  it('desligado não acessa o GitHub, e a escolha fica gravada', async () => {
    const { checker, create, fetch, notify } = await setup()
    await checker.checkIfDue()
    await checker.setEnabled(false)
    expect(notify).toHaveBeenLastCalledWith(null)

    fetch.mockClear()
    const reopened = await create()
    await reopened.checkIfDue()
    expect(reopened.isEnabled()).toBe(false)
    expect(fetch).not.toHaveBeenCalled()

    await reopened.setEnabled(true)
    expect(reopened.getAvailable()).toEqual(BETA_9)
  })

  it.each([
    'não é json',
    'null',
    '{}',
  ])('arquivo de opções inválido (%s) vale como ligado', async (file) => {
    const { checker } = await setup(file)

    expect(checker.isEnabled()).toBe(true)
  })
})
