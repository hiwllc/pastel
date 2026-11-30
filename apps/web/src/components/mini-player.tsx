import { Pause, Play, SkipForward } from 'phosphor-react'
import { usePlayer } from '../player-context'
import { CoverImage } from './cover-image'

// Barra fixa no rodapé; tocar nela abre a tela "tocando agora"
export function MiniPlayer({ onExpand }: { onExpand: () => void }) {
  const {
    current,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    toggle,
    next,
    error,
  } = usePlayer()

  if (!current) {
    return null
  }

  const progress =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0

  return (
    <div className="border-t border-pastel-200 bg-pastel-100/95 backdrop-blur">
      <div className="h-0.5 bg-pastel-200">
        <div
          className="h-full bg-pastel-600 transition-[width]"
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="flex items-center gap-3 px-3 py-2">
        <button
          type="button"
          onClick={onExpand}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-label="Abrir o player"
        >
          <CoverImage track={current} className="size-11 rounded-lg" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">
              {current.title}
            </span>
            <span className="block truncate text-xs text-pastel-400">
              {error ?? current.artist}
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={toggle}
          className="flex size-11 items-center justify-center rounded-full text-pastel-900"
          aria-label={isPlaying ? 'Pausar' : 'Tocar'}
        >
          {isPlaying ? (
            <Pause size={26} weight="fill" />
          ) : (
            <Play
              size={26}
              weight="fill"
              className={isLoading ? 'opacity-40' : undefined}
            />
          )}
        </button>
        <button
          type="button"
          onClick={next}
          className="flex size-11 items-center justify-center rounded-full text-pastel-700"
          aria-label="Próxima"
        >
          <SkipForward size={24} weight="fill" />
        </button>
      </div>
    </div>
  )
}
