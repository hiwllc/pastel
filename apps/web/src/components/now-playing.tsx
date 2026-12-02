import type { CloudTrack } from '@pastel/shared'
import {
  CaretDown,
  Heart,
  Pause,
  Play,
  ShareNetwork,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'phosphor-react'
import { useState } from 'react'
import { useLibrary } from '../library-context'
import { usePlayer } from '../player-context'
import { formatDuration } from '../utils'
import { CoverImage } from './cover-image'
import { ShareSheet } from './share-sheet'

// Tela cheia: capa grande, barra de progresso arrastável e os controles
export function NowPlaying({ onClose }: { onClose: () => void }) {
  const {
    current,
    source,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    error,
    toggle,
    next,
    previous,
    seek,
    shuffle,
    toggleShuffle,
  } = usePlayer()
  const { tracksById, toggleLiked } = useLibrary()
  // A faixa do card fica fixa, mesmo que a música avance com ele aberto
  const [sharing, setSharing] = useState<CloudTrack | null>(null)
  // Enquanto arrasta, mostra a posição do dedo (o áudio só pula ao soltar)
  const [dragging, setDragging] = useState<number | null>(null)

  if (!current) {
    return null
  }

  // A fila guarda uma cópia da faixa: a curtida atual está na biblioteca
  const liked = (tracksById.get(current.id) ?? current).likedAt !== null
  const position = dragging ?? currentTime
  const total = duration || (current.durationMs ?? 0) / 1000

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-pastel-50 px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          className="-ml-2 flex size-11 items-center justify-center text-pastel-700"
          aria-label="Fechar o player"
        >
          <CaretDown size={26} />
        </button>
        <p className="truncate px-2 text-center text-xs text-pastel-400">
          {source?.kind === 'playlist'
            ? `Tocando de ${source.name}`
            : 'Biblioteca'}
        </p>
        <button
          type="button"
          onClick={() => setSharing(current)}
          className="-mr-2 flex size-11 items-center justify-center text-pastel-700"
          aria-label="Compartilhar"
        >
          <ShareNetwork size={22} />
        </button>
      </div>

      <div className="flex flex-1 items-center justify-center py-6">
        <CoverImage
          track={current}
          className="aspect-square w-full max-w-sm rounded-3xl shadow-xl shadow-pastel-900/10"
        />
      </div>

      <div className="space-y-1">
        <h2 className="truncate text-xl font-semibold">{current.title}</h2>
        <p className="truncate text-pastel-400">{current.artist}</p>
        {error ? (
          <p className="text-sm text-accent-pink-text">{error}</p>
        ) : null}
      </div>

      <div className="mt-6 space-y-1">
        <input
          type="range"
          min={0}
          max={total || 1}
          step={0.1}
          value={Math.min(position, total || 1)}
          onChange={(event) => setDragging(Number(event.target.value))}
          onPointerUp={() => {
            if (dragging !== null) seek(dragging)
            setDragging(null)
          }}
          onKeyUp={() => {
            if (dragging !== null) seek(dragging)
            setDragging(null)
          }}
          aria-label="Posição na faixa"
          className="w-full accent-pastel-600"
        />
        <div className="flex justify-between text-xs text-pastel-400 tabular-nums">
          <span>{formatDuration(position * 1000)}</span>
          <span>{formatDuration(total * 1000)}</span>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <button
          type="button"
          onClick={toggleShuffle}
          className={`flex size-11 items-center justify-center rounded-full ${
            shuffle ? 'bg-pastel-200 text-pastel-900' : 'text-pastel-400'
          }`}
          aria-label="Aleatório"
          aria-pressed={shuffle}
        >
          <Shuffle size={22} weight={shuffle ? 'bold' : 'regular'} />
        </button>
        <button
          type="button"
          onClick={previous}
          className="flex size-14 items-center justify-center text-pastel-700"
          aria-label="Anterior"
        >
          <SkipBack size={32} weight="fill" />
        </button>
        <button
          type="button"
          onClick={toggle}
          className="flex size-18 items-center justify-center rounded-full bg-pastel-900 text-pastel-50"
          aria-label={isPlaying ? 'Pausar' : 'Tocar'}
        >
          {isPlaying ? (
            <Pause size={34} weight="fill" />
          ) : (
            <Play
              size={34}
              weight="fill"
              className={isLoading ? 'opacity-50' : undefined}
            />
          )}
        </button>
        <button
          type="button"
          onClick={next}
          className="flex size-14 items-center justify-center text-pastel-700"
          aria-label="Próxima"
        >
          <SkipForward size={32} weight="fill" />
        </button>
        <button
          type="button"
          onClick={() => toggleLiked(current.id)}
          className={`flex size-11 items-center justify-center ${
            liked ? 'text-accent-pink-text' : 'text-pastel-400'
          }`}
          aria-label="Curtir"
          aria-pressed={liked}
        >
          <Heart size={24} weight={liked ? 'fill' : 'regular'} />
        </button>
      </div>

      {sharing ? (
        <ShareSheet track={sharing} onClose={() => setSharing(null)} />
      ) : null}
    </div>
  )
}
