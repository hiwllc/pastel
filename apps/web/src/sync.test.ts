import type { CloudPlaylist, CloudTrack } from '@pastel/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearLocalDb, type LocalDb, openLocalDb } from './db'
import {
  readLibrary,
  resolvePlaylistTracks,
  SYNC_OVERLAP_MS,
  syncLibrary,
} from './sync'

const track = (
  id: string,
  overrides: Partial<CloudTrack> = {},
): CloudTrack => ({
  id,
  title: `Faixa ${id}`,
  artist: 'Artista',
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

const playlist = (
  id: string,
  trackIds: Array<string>,
  overrides: Partial<CloudPlaylist> = {},
): CloudPlaylist => ({
  id,
  name: `Playlist ${id}`,
  trackIds,
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
  ...overrides,
})

let db: LocalDb
let counter = 0

beforeEach(async () => {
  counter += 1
  db = await openLocalDb(`test-${counter}`)
})

function fakeApi(responses: {
  tracks: Array<{ tracks: Array<CloudTrack>; serverTime: number }>
  playlists: Array<{ playlists: Array<CloudPlaylist>; serverTime: number }>
}) {
  return {
    sendActivity: vi.fn(async () => {}),
    listTracks: vi.fn(
      async (_since?: number | null) =>
        responses.tracks.shift() ?? { tracks: [], serverTime: 0 },
    ),
    listPlaylists: vi.fn(
      async (_since?: number | null) =>
        responses.playlists.shift() ?? { playlists: [], serverTime: 0 },
    ),
  }
}

describe('sync da biblioteca', () => {
  it('primeira vez pede tudo; depois desde o serverTime anterior, com margem', async () => {
    const serverTime = 10 * SYNC_OVERLAP_MS
    const api = fakeApi({
      tracks: [{ tracks: [track('b'), track('a')], serverTime }],
      playlists: [{ playlists: [playlist('p', ['a', 'b'])], serverTime }],
    })

    await syncLibrary(api, db)
    await syncLibrary(api, db)

    const since = serverTime - SYNC_OVERLAP_MS
    expect(api.listTracks.mock.calls).toEqual([[null], [since]])
    expect(api.listPlaylists.mock.calls).toEqual([[null], [since]])
    const library = await readLibrary(db)
    expect(library.tracks.map((item) => item.id)).toEqual(['a', 'b'])
    expect(library.playlists.map((item) => item.id)).toEqual(['p'])
  })

  it('aplica alterações e os avisos de remoção', async () => {
    const api = fakeApi({
      tracks: [
        { tracks: [track('a'), track('b')], serverTime: 100 },
        {
          tracks: [
            track('a', { title: 'Renomeada' }),
            track('b', { deletedAt: 150 }),
          ],
          serverTime: 200,
        },
      ],
      playlists: [
        { playlists: [playlist('p', ['a'])], serverTime: 100 },
        { playlists: [playlist('p', [], { deletedAt: 150 })], serverTime: 200 },
      ],
    })

    await syncLibrary(api, db)
    await syncLibrary(api, db)

    const library = await readLibrary(db)
    expect(library.tracks.map((item) => item.title)).toEqual(['Renomeada'])
    expect(library.playlists).toEqual([])
  })

  it('não perde uma mudança gravada com horário anterior à marca', async () => {
    // O desktop começou a enviar em 900, o celular sincronizou em 1000 (antes
    // de a mudança ser salva) e só depois ela apareceu, com updated_at 900
    const serverTime = 10 * SYNC_OVERLAP_MS
    const api = fakeApi({
      tracks: [],
      playlists: [
        { playlists: [playlist('p', ['a'])], serverTime },
        {
          playlists: [
            playlist('p', ['a', 'b', 'c'], { updatedAt: serverTime - 100 }),
          ],
          serverTime: serverTime + 1000,
        },
      ],
    })

    await syncLibrary(api, db)
    await syncLibrary(api, db)

    const requestedSince = api.listPlaylists.mock.calls[1]?.[0] ?? 0
    expect(requestedSince).toBeLessThan(serverTime - 100)
    expect((await readLibrary(db)).playlists[0]?.trackIds).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('mostra só faixas com áudio', async () => {
    const api = fakeApi({
      tracks: [
        {
          tracks: [track('a'), track('b', { hasAudio: false })],
          serverTime: 1,
        },
      ],
      playlists: [{ playlists: [], serverTime: 1 }],
    })

    await syncLibrary(api, db)

    expect((await readLibrary(db)).tracks.map((item) => item.id)).toEqual(['a'])
  })

  it('não avança a marca se a API falhar', async () => {
    const api = fakeApi({ tracks: [], playlists: [] })
    api.listTracks.mockRejectedValueOnce(new Error('offline'))

    await expect(syncLibrary(api, db)).rejects.toThrow('offline')
    expect(await db.get('meta', 'tracksSince')).toBeUndefined()
  })

  it('limpar apaga a cópia local e a marca', async () => {
    const api = fakeApi({
      tracks: [{ tracks: [track('a')], serverTime: 100 }],
      playlists: [{ playlists: [], serverTime: 100 }],
    })
    await syncLibrary(api, db)

    await clearLocalDb(db)

    expect((await readLibrary(db)).tracks).toEqual([])
    expect(await db.get('meta', 'tracksSince')).toBeUndefined()
  })
})

describe('resolvePlaylistTracks', () => {
  it('segue a ordem da playlist e conta as que ainda estão subindo', () => {
    const byId = new Map([
      ['a', track('a')],
      ['b', track('b', { hasAudio: false })],
      ['c', track('c')],
    ])

    const result = resolvePlaylistTracks(
      playlist('p', ['c', 'b', 'x', 'a']),
      byId,
    )

    expect(result.tracks.map((item) => item.id)).toEqual(['c', 'a'])
    expect(result.pending).toBe(2)
  })
})
