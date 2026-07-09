import { describe, expect, it, vi } from 'vitest'
import { createIpcHandlers } from './ipc-handlers'
import type { LibraryRepository } from './library-repository'

function createRepository(): LibraryRepository {
  return {
    list: vi.fn(() => ({ tracks: [], total: 0 })),
    upsert: vi.fn(),
    deleteAll: vi.fn(() => 0),
  }
}

describe('IPC handlers', () => {
  it('responds to ping with pong', () => {
    const handlers = createIpcHandlers({
      repository: createRepository(),
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    expect(handlers.ping()).toBe('pong')
  })

  it('returns a page of the persisted library', () => {
    const repository = createRepository()
    const handlers = createIpcHandlers({
      repository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(),
      scanLibrary: vi.fn(),
    })

    expect(handlers.listLibrary({ limit: 50, offset: 0 })).toEqual({
      tracks: [],
      total: 0,
    })
    expect(repository.list).toHaveBeenCalledWith({ limit: 50, offset: 0 })
  })

  it('removes all persisted tracks when resetting the library', async () => {
    const repository = createRepository()
    vi.mocked(repository.deleteAll).mockReturnValue(12)
    const handlers = createIpcHandlers({
      repository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(async () => true),
      scanLibrary: vi.fn(),
    })

    await expect(handlers.resetLibrary()).resolves.toEqual({
      confirmed: true,
      deleted: 12,
    })

    expect(repository.deleteAll).toHaveBeenCalledOnce()
  })

  it('keeps persisted tracks when reset is cancelled', async () => {
    const repository = createRepository()
    const handlers = createIpcHandlers({
      repository,
      chooseLibraryDirectory: vi.fn(),
      confirmLibraryReset: vi.fn(async () => false),
      scanLibrary: vi.fn(),
    })

    await expect(handlers.resetLibrary()).resolves.toEqual({
      confirmed: false,
      deleted: 0,
    })
    expect(repository.deleteAll).not.toHaveBeenCalled()
  })

  it('does not scan when directory selection is cancelled', async () => {
    const scanLibrary = vi.fn()
    const handlers = createIpcHandlers({
      repository: createRepository(),
      chooseLibraryDirectory: vi.fn(async () => null),
      confirmLibraryReset: vi.fn(),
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
      confirmLibraryReset: vi.fn(),
      scanLibrary,
    })

    await expect(handlers.scanLibrary()).resolves.toEqual(scanResult)
    expect(scanLibrary).toHaveBeenCalledWith('/music')
  })
})
