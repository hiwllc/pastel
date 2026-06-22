import { describe, expect, it, vi } from 'vitest'
import { createIpcHandlers } from './ipc-handlers'
import type { LibraryRepository } from './library-repository'

function createRepository(): LibraryRepository {
  return {
    list: vi.fn(() => []),
    upsert: vi.fn(),
  }
}

describe('IPC handlers', () => {
  it('responds to ping with pong', () => {
    const handlers = createIpcHandlers({
      repository: createRepository(),
      chooseLibraryDirectory: vi.fn(),
      scanLibrary: vi.fn(),
    })

    expect(handlers.ping()).toBe('pong')
  })

  it('returns the persisted library', () => {
    const repository = createRepository()
    const handlers = createIpcHandlers({
      repository,
      chooseLibraryDirectory: vi.fn(),
      scanLibrary: vi.fn(),
    })

    expect(handlers.listLibrary()).toEqual([])
    expect(repository.list).toHaveBeenCalledOnce()
  })

  it('does not scan when directory selection is cancelled', async () => {
    const scanLibrary = vi.fn()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      chooseLibraryDirectory: vi.fn(async () => null),
      scanLibrary,
    })

    await expect(handlers.scanLibrary()).resolves.toMatchObject({
      cancelled: true,
      directory: null,
    })
    expect(scanLibrary).not.toHaveBeenCalled()
  })

  it('scans the selected directory', async () => {
    const scanResult = {
      directory: '/music',
      discovered: 2,
      indexed: 2,
      failed: 0,
      cancelled: false,
    }
    const scanLibrary = vi.fn(async () => scanResult)
    const handlers = createIpcHandlers({
      repository: createRepository(),
      chooseLibraryDirectory: vi.fn(async () => '/music'),
      scanLibrary,
    })

    await expect(handlers.scanLibrary()).resolves.toEqual(scanResult)
    expect(scanLibrary).toHaveBeenCalledWith('/music')
  })
})
