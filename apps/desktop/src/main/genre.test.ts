import { describe, expect, it } from 'vitest'
import { countGenres, genreFromPath, resolveGenre, splitGenres } from './genre'

describe('genre', () => {
  it('uses the parent folder name as genre', () => {
    expect(
      genreFromPath('/Volumes/HUB/Music Library/Bass House/track.aiff'),
    ).toBe('Bass House')
  })

  it('prefers the file tags over the folder', () => {
    expect(resolveGenre(['Trance', 'Progressive'], '/music/House/a.mp3')).toBe(
      'Trance; Progressive',
    )
  })

  it('falls back to the folder when tags are missing or blank', () => {
    expect(resolveGenre(undefined, '/music/Trance/a.mp3')).toBe('Trance')
    expect(resolveGenre(['  ', ''], '/music/Trance/a.mp3')).toBe('Trance')
  })

  it('dedupes repeated tag values', () => {
    expect(resolveGenre(['Trance', 'Trance'], '/x/a.mp3')).toBe('Trance')
  })

  it('splits the stored genre column', () => {
    expect(splitGenres('Trance; Progressive')).toEqual([
      'Trance',
      'Progressive',
    ])
    expect(splitGenres(null)).toEqual([])
  })

  it('counts each genre of a multi-genre track and merges case variants', () => {
    expect(
      countGenres([
        { genre: 'Trance; Progressive' },
        { genre: 'Trance' },
        { genre: 'trance' },
        { genre: 'Bass House' },
        { genre: null },
      ]),
    ).toEqual([
      { name: 'Trance', count: 3 },
      { name: 'Bass House', count: 1 },
      { name: 'Progressive', count: 1 },
    ])
  })
})
