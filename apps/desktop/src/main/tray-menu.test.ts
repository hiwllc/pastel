import type { NativeImage } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { buildTrayMenuTemplate, type TrayHandlers } from './tray-menu'

function createHandlers(): TrayHandlers {
  return {
    onTogglePlay: vi.fn(),
    onNext: vi.fn(),
    onPrevious: vi.fn(),
    onShowWindow: vi.fn(),
    onToggleUpdateNotices: vi.fn(),
    onQuit: vi.fn(),
  }
}

describe('tray menu', () => {
  it('shows a placeholder and disables transport controls when nothing is playing', () => {
    const handlers = createHandlers()
    const template = buildTrayMenuTemplate(
      { currentTrackTitle: null, currentTrackId: null, isPlaying: false },
      handlers,
      true,
    )

    expect(template[0]).toMatchObject({
      label: 'Nenhuma música tocando',
      enabled: false,
    })
    expect(template[2]).toMatchObject({
      label: 'Faixa anterior',
      enabled: false,
    })
    expect(template[3]).toMatchObject({ label: 'Tocar', enabled: false })
    expect(template[4]).toMatchObject({
      label: 'Próxima faixa',
      enabled: false,
    })
  })

  it('shows the track title and enables transport controls while playing', () => {
    const handlers = createHandlers()
    const template = buildTrayMenuTemplate(
      {
        currentTrackTitle: 'Walk The Line',
        currentTrackId: 1,
        isPlaying: true,
      },
      handlers,
      true,
    )

    expect(template[0]).toMatchObject({
      label: 'Walk The Line',
      enabled: false,
    })
    expect(template[3]).toMatchObject({ label: 'Pausar', enabled: true })
  })

  it('has no icon on the track item when none is provided', () => {
    const handlers = createHandlers()
    const template = buildTrayMenuTemplate(
      {
        currentTrackTitle: 'Walk The Line',
        currentTrackId: 1,
        isPlaying: true,
      },
      handlers,
      true,
    )

    expect(template[0]).not.toHaveProperty('icon')
  })

  it('puts the track cover on the track item when an icon is provided', () => {
    const handlers = createHandlers()
    const trackIcon = {} as NativeImage
    const template = buildTrayMenuTemplate(
      {
        currentTrackTitle: 'Walk The Line',
        currentTrackId: 1,
        isPlaying: true,
      },
      handlers,
      true,
      trackIcon,
    )

    expect(template[0]).toMatchObject({ icon: trackIcon })
  })

  it('shows "Tocar" when paused with a current track', () => {
    const handlers = createHandlers()
    const template = buildTrayMenuTemplate(
      {
        currentTrackTitle: 'Walk The Line',
        currentTrackId: 1,
        isPlaying: false,
      },
      handlers,
      true,
    )

    expect(template[3]).toMatchObject({ label: 'Tocar', enabled: true })
  })

  it('wires each item to its handler', () => {
    const handlers = createHandlers()
    const template = buildTrayMenuTemplate(
      {
        currentTrackTitle: 'Walk The Line',
        currentTrackId: 1,
        isPlaying: true,
      },
      handlers,
      true,
    )

    const previous = template[2]
    const toggle = template[3]
    const next = template[4]
    const show = template[6]
    const updates = template[7]
    const quit = template[8]

    if (
      previous?.type === 'separator' ||
      toggle?.type === 'separator' ||
      next?.type === 'separator' ||
      show?.type === 'separator' ||
      updates?.type === 'separator' ||
      quit?.type === 'separator'
    ) {
      throw new Error('expected clickable menu items')
    }

    previous?.click?.(
      undefined as never,
      undefined as never,
      undefined as never,
    )
    toggle?.click?.(undefined as never, undefined as never, undefined as never)
    next?.click?.(undefined as never, undefined as never, undefined as never)
    show?.click?.(undefined as never, undefined as never, undefined as never)
    updates?.click?.(undefined as never, undefined as never, undefined as never)
    quit?.click?.(undefined as never, undefined as never, undefined as never)

    expect(handlers.onPrevious).toHaveBeenCalledOnce()
    expect(handlers.onTogglePlay).toHaveBeenCalledOnce()
    expect(handlers.onNext).toHaveBeenCalledOnce()
    expect(handlers.onShowWindow).toHaveBeenCalledOnce()
    expect(handlers.onToggleUpdateNotices).toHaveBeenCalledOnce()
    expect(handlers.onQuit).toHaveBeenCalledOnce()
  })

  it.each([
    true,
    false,
  ])('reflects whether update notices are enabled (%s)', (enabled) => {
    const template = buildTrayMenuTemplate(
      { currentTrackTitle: null, currentTrackId: null, isPlaying: false },
      createHandlers(),
      enabled,
    )

    expect(template[7]).toMatchObject({ type: 'checkbox', checked: enabled })
  })
})
