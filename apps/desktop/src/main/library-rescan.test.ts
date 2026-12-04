import { describe, expect, it, vi } from 'vitest'
import { createLibraryRescan } from './library-rescan'
import type { LibraryScanner } from './library-scanner'

function scanResult(directory: string, indexed: number) {
  return {
    directory,
    discovered: indexed,
    indexed,
    failed: 0,
    failedPaths: [],
    cancelled: false,
  }
}

function setup(folders: Array<string>, scanLibrary: LibraryScanner) {
  const onIndexed = vi.fn()
  const rescan = createLibraryRescan({
    folders: {
      list: () => folders,
      listExcludedPaths: () => ['/music/removed.mp3'],
    },
    repository: {
      listFileStates: () => [
        { path: '/music/known.mp3', fileSize: 10, modifiedAt: 100 },
      ],
    },
    scanLibrary,
    onIndexed,
  })

  return { rescan, onIndexed }
}

describe('library rescan', () => {
  it('only reads new or changed files, and never the removed ones', async () => {
    const scanLibrary = vi.fn<LibraryScanner>(async (directory) =>
      scanResult(directory, 0),
    )
    const { rescan, onIndexed } = setup(['/music'], scanLibrary)

    await rescan.run()

    const shouldSkip = scanLibrary.mock.calls[0]?.[2]?.shouldSkip
    const file = { fileSize: 10, modifiedAt: 100 }
    expect(shouldSkip?.('/music/known.mp3', file)).toBe(true)
    expect(shouldSkip?.('/music/known.mp3', { ...file, modifiedAt: 200 })).toBe(
      false,
    )
    expect(shouldSkip?.('/music/new.mp3', file)).toBe(false)
    expect(shouldSkip?.('/music/removed.mp3', file)).toBe(true)
    expect(onIndexed).not.toHaveBeenCalled()
  })

  it('continues to the next folder when one is unavailable', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { rescan, onIndexed } = setup(
      ['/usb', '/music'],
      async (directory) => {
        if (directory === '/usb') {
          throw new Error('ENOENT')
        }
        return scanResult(directory, 3)
      },
    )

    await rescan.run()

    expect(onIndexed).toHaveBeenCalledExactlyOnceWith(3)
    warn.mockRestore()
  })

  it('does not overlap runs, and cancelling skips the remaining folders', async () => {
    let finish = () => {}
    const scanLibrary = vi.fn<LibraryScanner>(
      (directory) =>
        new Promise((resolve) => {
          finish = () => resolve(scanResult(directory, 0))
        }),
    )
    const { rescan } = setup(['/a', '/b'], scanLibrary)

    const first = rescan.run()
    await rescan.run()
    expect(scanLibrary).toHaveBeenCalledOnce()

    rescan.cancel()
    finish()
    await first
    expect(scanLibrary).toHaveBeenCalledOnce()
    expect(scanLibrary.mock.calls[0]?.[2]?.signal?.aborted).toBe(true)

    void rescan.run()
    expect(scanLibrary).toHaveBeenCalledTimes(2)
  })
})
