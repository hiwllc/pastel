import { describe, expect, it } from 'vitest'
import {
  inferLibraryFolders,
  isInsideFolder,
  removeNestedFolders,
} from './library-folders'

describe('library folders', () => {
  it('does not confuse a sibling with the same prefix for a child', () => {
    expect(isInsideFolder('/music/set/a.mp3', '/music')).toBe(true)
    expect(isInsideFolder('/music-old/a.mp3', '/music')).toBe(false)
    expect(isInsideFolder('/a.mp3', '/')).toBe(true)
  })

  it('drops duplicates and folders inside another one', () => {
    expect(
      removeNestedFolders([
        '/music/house',
        '/music',
        '/music-old',
        '/music',
        '/music/a/b',
      ]),
    ).toEqual(['/music', '/music-old'])
  })

  it('infers folders from tracks without climbing to the common parent', () => {
    expect(
      inferLibraryFolders([
        '/home/w/house/a.mp3',
        '/home/w/house/deep/b.mp3',
        '/home/w/trance/c.mp3',
      ]),
    ).toEqual(['/home/w/house', '/home/w/trance'])
  })
})
