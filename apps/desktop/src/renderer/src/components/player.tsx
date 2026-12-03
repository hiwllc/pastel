import {
  DotsThree,
  Heart,
  Pause,
  Play,
  Shuffle,
  SkipBack,
  SkipForward,
  SpeakerLow,
} from 'phosphor-react'
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useRef,
  useState,
} from 'react'
import { toCoverThumbnailUrl } from '../../../shared/cover'
import { cn } from '../../../shared/utils'
import { useCloud } from '../cloud-context'
import { useLibrary } from '../library-context'
import { usePlayer } from '../player-context'
import { useAddToPlaylistMenuItem } from '../use-add-to-playlist-menu-item'
import { useCloudMenuItems } from '../use-cloud-menu-items'
import { CloudStatusIcon } from './cloud-status-icon'
import { DropdownMenu } from './dropdown-menu'
import { Tooltip } from './tooltip'

const SEEK_STEP_SECONDS = 5
const VOLUME_STEP = 0.05

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) {
    return '0:00'
  }

  const total = Math.floor(seconds)
  const minutes = Math.floor(total / 60)
  const secs = total % 60

  return `${minutes}:${secs.toString().padStart(2, '0')}`
}

export function Player() {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    error,
    sourcePlaylist,
    isAutoplay,
    togglePlay,
    seek,
    setVolume,
    skipNext,
    skipPrevious,
    toggleCurrentTrackLiked,
    isShuffle,
    toggleShuffle,
  } = usePlayer()
  const { deleteTrack } = useLibrary()
  const buildAddToPlaylistItem = useAddToPlaylistMenuItem()
  const buildCloudItems = useCloudMenuItems()
  const { getStatus: getCloudStatus } = useCloud()

  const progressRef = useRef<HTMLDivElement>(null)
  const volumeRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [marqueeDistance, setMarqueeDistance] = useState(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measures marqueeDistance whenever the current track's title changes, not because the effect body reads currentTrack.title directly
  useEffect(() => {
    const el = titleRef.current

    if (!el) {
      setMarqueeDistance(0)
      return
    }

    setMarqueeDistance(Math.max(0, el.scrollWidth - el.clientWidth))
  }, [currentTrack?.title])

  const handleSeek = (event: MouseEvent<HTMLDivElement>) => {
    const bar = progressRef.current

    if (!bar || !duration) {
      return
    }

    const rect = bar.getBoundingClientRect()
    const ratio = Math.min(
      1,
      Math.max(0, (event.clientX - rect.left) / rect.width),
    )
    seek(ratio * duration)
  }

  const handleVolumeChange = (event: MouseEvent<HTMLDivElement>) => {
    const bar = volumeRef.current

    if (!bar) {
      return
    }

    const rect = bar.getBoundingClientRect()
    const ratio = Math.min(
      1,
      Math.max(0, (event.clientX - rect.left) / rect.width),
    )
    setVolume(ratio)
  }

  const handleProgressKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      seek(Math.min(duration, currentTime + SEEK_STEP_SECONDS))
    } else if (event.key === 'ArrowLeft') {
      seek(Math.max(0, currentTime - SEEK_STEP_SECONDS))
    }
  }

  const handleVolumeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      setVolume(volume + VOLUME_STEP)
    } else if (event.key === 'ArrowLeft') {
      setVolume(volume - VOLUME_STEP)
    }
  }

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0

  return (
    <div className="fixed flex justify-between items-center gap-3 sm:gap-6 md:gap-14 px-3 sm:px-4 py-4 sm:py-6 bottom-0 bg-pastel-100 border-t border-t-pastel-300 left-[var(--sidebar-width)] right-0">
      {/* Track Info */}
      <div className="flex gap-2 items-center min-w-0 shrink">
        {currentTrack?.coverUrl ? (
          <img
            src={toCoverThumbnailUrl(currentTrack.coverUrl)}
            alt=""
            className="size-9 sm:size-11 shrink-0 rounded-xl object-cover"
          />
        ) : (
          <div className="size-9 sm:size-11 shrink-0 bg-accent-pink/30 rounded-xl" />
        )}

        <div className="group leading-px w-40 shrink-0 hidden sm:block">
          <div className="overflow-hidden">
            <h3
              ref={titleRef}
              style={
                {
                  '--marquee-distance': `${marqueeDistance}px`,
                } as CSSProperties
              }
              className={cn(
                'whitespace-nowrap text-sm font-medium text-pastel-800 transition-transform duration-[2000ms] ease-linear',
                marqueeDistance > 0 &&
                  'group-hover:-translate-x-[var(--marquee-distance)]',
              )}
            >
              {currentTrack?.title ?? 'Nenhuma música selecionada'}
            </h3>
          </div>
          <small className="text-xs font-medium text-pastel-400/60 truncate block">
            {error ?? currentTrack?.artist ?? ''}
          </small>
          {sourcePlaylist ? (
            <small className="text-[10px] font-medium text-pastel-400/50 truncate block">
              Tocando de: {sourcePlaylist.name}
            </small>
          ) : isAutoplay ? (
            <small className="text-[10px] font-medium text-pastel-400/50 truncate block">
              Recomendação automática
            </small>
          ) : null}
        </div>

        {currentTrack ? (
          <CloudStatusIcon status={getCloudStatus(currentTrack.id)} />
        ) : null}

        <Tooltip
          label={currentTrack?.likedAt ? 'Remover dos favoritos' : 'Favoritar'}
        >
          <button
            type="button"
            onClick={() => {
              void toggleCurrentTrackLiked()
            }}
            disabled={!currentTrack}
            aria-label={
              currentTrack?.likedAt ? 'Remover dos favoritos' : 'Favoritar'
            }
            className="shrink-0 text-pastel-400 hover:text-accent-pink-text disabled:opacity-40"
          >
            <Heart
              size={16}
              weight={currentTrack?.likedAt ? 'fill' : 'regular'}
              className={
                currentTrack?.likedAt ? 'text-accent-pink-text' : undefined
              }
            />
          </button>
        </Tooltip>

        {currentTrack ? (
          <Tooltip label="Mais opções">
            <DropdownMenu
              trigger={<DotsThree size={16} className="text-pastel-500" />}
              ariaLabel="Mais opções"
              placement="top"
              items={[
                buildAddToPlaylistItem(currentTrack.id),
                ...buildCloudItems(currentTrack.id),
                {
                  key: 'delete',
                  label: 'Remover da biblioteca',
                  confirmLabel: 'Confirmar remoção?',
                  destructive: true,
                  // Pula pra próxima antes de remover: depois da remoção a faixa
                  // some da fila da Biblioteca e o "próxima" não acharia onde estava
                  onSelect: () => {
                    const trackId = currentTrack.id
                    skipNext()
                    void deleteTrack(trackId)
                  },
                },
              ]}
            />
          </Tooltip>
        ) : null}
      </div>

      {/* Player */}
      <div className="flex-1 min-w-0 w-full sm:max-w-xs md:max-w-sm">
        {/* controls */}
        <div className="space-y-2">
          <div className="flex items-center justify-evenly">
            <Tooltip label={isShuffle ? 'Desligar aleatório' : 'Aleatório'}>
              <button
                type="button"
                onClick={toggleShuffle}
                aria-label="Aleatório"
                aria-pressed={isShuffle}
                className={cn(
                  'hover:text-pastel-300',
                  isShuffle ? 'text-accent-pink' : 'text-pastel-400',
                )}
              >
                <Shuffle size={16} weight={isShuffle ? 'bold' : 'regular'} />
              </button>
            </Tooltip>

            <Tooltip label="Faixa anterior">
              <button
                type="button"
                onClick={skipPrevious}
                disabled={!currentTrack}
                aria-label="Faixa anterior"
                className="text-pastel-600 hover:text-pastel-300 disabled:opacity-40"
              >
                <SkipBack size={16} />
              </button>
            </Tooltip>

            <Tooltip label={isPlaying ? 'Pausar' : 'Tocar'}>
              <button
                type="button"
                onClick={togglePlay}
                disabled={!currentTrack}
                aria-label={isPlaying ? 'Pausar' : 'Tocar'}
                className="text-pastel-600 hover:text-pastel-300 disabled:opacity-40"
              >
                {isPlaying ? <Pause size={20} /> : <Play size={20} />}
              </button>
            </Tooltip>

            <Tooltip label="Próxima faixa">
              <button
                type="button"
                onClick={skipNext}
                disabled={!currentTrack}
                aria-label="Próxima faixa"
                className="text-pastel-600 hover:text-pastel-300 disabled:opacity-40"
              >
                <SkipForward size={16} />
              </button>
            </Tooltip>

            {/* Mesmo tamanho do aleatório, pra manter o play no centro */}
            <span aria-hidden className="size-4" />
          </div>

          <div className="w-full flex items-center gap-2">
            <span className="text-xs text-pastel-500 shrink-0">
              {formatTime(currentTime)}
            </span>
            <div
              ref={progressRef}
              role="slider"
              tabIndex={0}
              aria-label="Progresso"
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={currentTime}
              onClick={handleSeek}
              onKeyDown={handleProgressKeyDown}
              className="w-full h-1.5 bg-pastel-300 rounded-md cursor-pointer"
            >
              <div
                className="h-1.5 bg-pastel-900/80 rounded-md"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="text-xs text-pastel-500 shrink-0">
              {formatTime(duration)}
            </span>
          </div>
        </div>
      </div>

      {/* Volume */}
      <div className="hidden md:flex items-center w-24 lg:w-32 gap-2 shrink-0">
        <Tooltip label="Volume">
          <SpeakerLow size={16} />
        </Tooltip>
        <div
          ref={volumeRef}
          role="slider"
          tabIndex={0}
          aria-label="Volume"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(volume * 100)}
          onClick={handleVolumeChange}
          onKeyDown={handleVolumeKeyDown}
          className="w-full h-1.5 bg-pastel-300 rounded-md cursor-pointer"
        >
          <div
            className="h-1.5 bg-pastel-900/40 rounded-md"
            style={{ width: `${volume * 100}%` }}
          />
        </div>
      </div>
    </div>
  )
}
