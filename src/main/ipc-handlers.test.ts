import { describe, expect, it } from 'vitest'
import { ipcHandlers } from './ipc-handlers'

describe('IPC handlers', () => {
  it('responds to ping with pong', () => {
    expect(ipcHandlers.ping()).toBe('pong')
  })
})
