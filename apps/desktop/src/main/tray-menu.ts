import type { MenuItemConstructorOptions } from 'electron'
import type { TrayPlayerState } from '../shared/player'

export type TrayHandlers = {
  onTogglePlay: () => void
  onNext: () => void
  onPrevious: () => void
  onShowWindow: () => void
  onQuit: () => void
}

export function buildTrayMenuTemplate(
  state: TrayPlayerState,
  handlers: TrayHandlers,
): Array<MenuItemConstructorOptions> {
  const hasTrack = state.currentTrackTitle !== null

  return [
    {
      label: state.currentTrackTitle ?? 'Nenhuma música tocando',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Faixa anterior',
      enabled: hasTrack,
      click: handlers.onPrevious,
    },
    {
      label: state.isPlaying ? 'Pausar' : 'Tocar',
      enabled: hasTrack,
      click: handlers.onTogglePlay,
    },
    {
      label: 'Próxima faixa',
      enabled: hasTrack,
      click: handlers.onNext,
    },
    { type: 'separator' },
    { label: 'Abrir Pastelplay', click: handlers.onShowWindow },
    { label: 'Sair', click: handlers.onQuit },
  ]
}
