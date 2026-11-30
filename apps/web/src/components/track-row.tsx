import type { CloudTrack } from '@pastel/shared'
import { ArrowCircleDown } from 'phosphor-react'
import { useDownloads } from '../downloads-context'
import { usePlayer } from '../player-context'
import { useOnline } from '../use-online'
import { cn, formatDuration } from '../utils'
import { CoverImage } from './cover-image'
import { PlayingIndicator } from './playing-indicator'

export function TrackRow({
  track,
  onPlay,
}: {
  track: CloudTrack
  onPlay: () => void
}) {
  const { current, isPlaying } = usePlayer()
  const { isDownloaded } = useDownloads()
  const online = useOnline()
  const isActive = current?.id === track.id
  const downloaded = isDownloaded(track.id)
  // Sem internet, só toca o que está no celular
  const unavailable = !online && !downloaded

  return (
    <button
      type="button"
      onClick={onPlay}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors active:bg-pastel-200',
        { 'bg-pastel-200/70': isActive, 'opacity-40': unavailable },
      )}
    >
      <CoverImage track={track} className="size-12 rounded-lg" />
      <span className="min-w-0 flex-1">
        <span
          className={cn('block truncate text-sm font-medium', {
            'text-pastel-600': isActive,
          })}
        >
          {track.title}
        </span>
        <span className="flex items-center gap-1 text-xs text-pastel-400">
          {downloaded ? (
            <ArrowCircleDown
              size={12}
              weight="fill"
              className="shrink-0 text-pastel-600"
              aria-label="Baixada"
            />
          ) : null}
          <span className="truncate">{track.artist}</span>
        </span>
      </span>
      {isActive && isPlaying ? (
        <PlayingIndicator className="text-pastel-600" />
      ) : (
        <span className="text-xs text-pastel-400 tabular-nums">
          {formatDuration(track.durationMs)}
        </span>
      )}
    </button>
  )
}
