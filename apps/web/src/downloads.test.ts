import type { CloudPlaylist, CloudTrack } from '@pastel/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryBlobStore } from './blob-store'
import { type LocalDb, openLocalDb } from './db'
import { createDownloadManager, wantedTracks } from './downloads'

const track = (
  id: string,
  overrides: Partial<CloudTrack> = {},
): CloudTrack => ({
  id,
  title: id,
  artist: 'A',
  album: null,
  genre: null,
  durationMs: 1000,
  sizeBytes: 10,
  hasAudio: true,
  hasCover: false,
  likedAt: null,
  likedChangedAt: null,
  lastPlayedAt: null,
  updatedAt: 1,
  deletedAt: null,
  ...overrides,
})

const playlist = (id: string, trackIds: Array<string>): CloudPlaylist => ({
  id,
  name: id,
  trackIds,
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
})

let db: LocalDb
let counter = 0
beforeEach(async () => {
  counter += 1
  db = await openLocalDb(`downloads-${counter}`)
})

function setup() {
  const store = createMemoryBlobStore()
  const api = {
    streamUrl: vi.fn(async (id: string) => ({
      url: `https://r2/audio/${id}`,
      method: 'GET' as const,
      expiresAt: 0,
      headers: {},
    })),
    coverUrl: vi.fn(async (id: string) => ({
      url: `https://r2/cover/${id}`,
      method: 'GET' as const,
      expiresAt: 0,
      headers: {},
    })),
  }
  const fetch = vi.fn(async (url: string) => new Response(`bytes of ${url}`))
  const onChange = vi.fn()
  const manager = createDownloadManager({
    api,
    db,
    store,
    fetch,
    now: () => 5,
    onChange,
  })
  return { manager, store, api, fetch, onChange }
}

describe('faixas pedidas pelas playlists offline', () => {
  it('junta sem repetir, só playlists marcadas e só faixas com áudio', () => {
    const byId = new Map([
      ['a', track('a')],
      ['b', track('b')],
      ['c', track('c', { hasAudio: false })],
      ['d', track('d')],
    ])
    const result = wantedTracks(
      new Set(['p1', 'p2', 'sumiu']),
      [
        playlist('p1', ['a', 'b', 'c']),
        playlist('p2', ['b']),
        playlist('p3', ['d']),
      ],
      byId,
    )
    expect(result.map((item) => item.id)).toEqual(['a', 'b'])
  })
})

describe('gerenciador de downloads', () => {
  it('baixa o que falta (áudio e capa) e grava o tamanho', async () => {
    const { manager, store } = setup()
    await manager.init()

    await manager.reconcile([track('a', { hasCover: true }), track('b')])
    await manager.whenIdle()

    const state = manager.getState()
    expect([...state.downloaded.keys()].sort()).toEqual(['a', 'b'])
    expect(state.downloaded.get('a')).toBeGreaterThan(0)
    expect(store.size()).toBe(3)
    expect(await (await manager.getBlob('audio', 'a'))?.text()).toBe(
      'bytes of https://r2/audio/a',
    )
    expect((await db.get('downloads', 'b'))?.downloadedAt).toBe(5)
  })

  it('não baixa de novo o que já está no celular, nem depois de reabrir', async () => {
    const first = setup()
    await first.manager.reconcile([track('a')])
    await first.manager.whenIdle()

    const reopened = setup()
    await reopened.manager.init()
    await reopened.manager.reconcile([track('a')])
    await reopened.manager.whenIdle()

    expect(reopened.fetch).not.toHaveBeenCalled()
    expect(reopened.manager.isDownloaded('a')).toBe(true)
  })

  it('apaga o que deixou de ser pedido', async () => {
    const { manager, store } = setup()
    await manager.reconcile([track('a'), track('b')])
    await manager.whenIdle()

    await manager.reconcile([track('a')])

    expect(manager.isDownloaded('b')).toBe(false)
    expect(await store.get('audio', 'b')).toBeNull()
    expect(await db.get('downloads', 'b')).toBeUndefined()
  })

  it('falha (offline, CORS) fica registrada e tenta de novo no próximo reconcile', async () => {
    const { manager, fetch } = setup()
    fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await manager.reconcile([track('a')])
    await manager.whenIdle()
    expect(manager.getState().failed.has('a')).toBe(true)

    await manager.reconcile([track('a')])
    await manager.whenIdle()
    expect(manager.isDownloaded('a')).toBe(true)
    expect(manager.getState().failed.size).toBe(0)
  })

  it('descarta uma faixa desmarcada enquanto baixava', async () => {
    const { manager, fetch } = setup()
    let release: (response: Response) => void = () => {}
    fetch.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve
        }),
    )

    void manager.reconcile([track('a')])
    await new Promise((resolve) => setTimeout(resolve, 0))
    await manager.reconcile([])
    release(new Response('x'))
    await manager.whenIdle()

    expect(manager.isDownloaded('a')).toBe(false)
  })

  it('apagar tudo limpa arquivos e registros', async () => {
    const { manager, store } = setup()
    await manager.reconcile([track('a')])
    await manager.whenIdle()

    await manager.clearAll()

    expect(store.size()).toBe(0)
    expect(await db.getAll('downloads')).toEqual([])
    expect(manager.isDownloaded('a')).toBe(false)
  })
})
