import type { CloudTrack } from '@pastel/shared'
import { usePlayer } from '../player-context'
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
  const isActive = current?.id === track.id

  return (
    <button
      type="button"
      onClick={onPlay}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors active:bg-pastel-200',
        { 'bg-pastel-200/70': isActive },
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
        <span className="block truncate text-xs text-pastel-400">
          {track.artist}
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
