import type { CloudPlaylist, CloudTrack } from '@pastel/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearLocalDb, type LocalDb, openLocalDb } from './db'
import { readLibrary, resolvePlaylistTracks, syncLibrary } from './sync'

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
    listTracks: vi.fn(
      async () => responses.tracks.shift() ?? { tracks: [], serverTime: 0 },
    ),
    listPlaylists: vi.fn(
      async () =>
        responses.playlists.shift() ?? { playlists: [], serverTime: 0 },
    ),
  }
}

describe('sync da biblioteca', () => {
  it('primeira vez pede tudo; depois só desde o serverTime anterior', async () => {
    const api = fakeApi({
      tracks: [{ tracks: [track('b'), track('a')], serverTime: 100 }],
      playlists: [{ playlists: [playlist('p', ['a', 'b'])], serverTime: 100 }],
    })

    await syncLibrary(api, db)
    await syncLibrary(api, db)

    expect(api.listTracks.mock.calls).toEqual([[null], [100]])
    expect(api.listPlaylists.mock.calls).toEqual([[null], [100]])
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
