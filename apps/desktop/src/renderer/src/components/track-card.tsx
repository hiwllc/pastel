import { DotsThree, Heart, Play } from 'phosphor-react'
import {
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { CloudTrackStatus } from '../../../shared/cloud'
import { toCoverThumbnailUrl } from '../../../shared/cover'
import { cn } from '../../../shared/utils'
import { CloudStatusIcon } from './cloud-status-icon'
import { DropdownMenu, type DropdownMenuItem } from './dropdown-menu'
import { PlayingIndicator } from './playing-indicator'
import { Tooltip } from './tooltip'

type TrackCardItem = {
  title: string
  artist: string
  url: string
  duration?: number | null
  coverUrl?: string | null
  order?: number
  color?: string
}

type Props = {
  track: TrackCardItem
  onPlay?: () => void
  isActive?: boolean
  isPlaying?: boolean
  isLiked?: boolean
  onToggleLike?: () => void
  menuItems?: Array<DropdownMenuItem>
  cloudStatus?: CloudTrackStatus | null
}

function duration(ms: number) {
  const total = Math.floor(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60

  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

export function TrackCard({
  track,
  onPlay,
  isActive = false,
  isPlaying = false,
  isLiked = false,
  onToggleLike,
  menuItems = [],
  cloudStatus = null,
}: Props) {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!onPlay) {
      return
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onPlay()
    }
  }

  const titleRef = useRef<HTMLHeadingElement>(null)
  const [marqueeDistance, setMarqueeDistance] = useState(0)

  useEffect(() => {
    const el = titleRef.current

    if (!el) {
      return
    }

    setMarqueeDistance(Math.max(0, el.scrollWidth - el.clientWidth))
  }, [])

  return (
    // biome-ignore lint/a11y/useSemanticElements: can't be a <button> — it wraps the DotsThree <button>, and button-in-button is invalid HTML
    <div
      className={cn(
        'flex group gap-3 items-center p-2 px-4 hover:bg-pastel-200/60 rounded-xl transition-colors',
        { 'bg-pastel-300/60': isActive },
      )}
      role="button"
      tabIndex={onPlay ? 0 : undefined}
      onClick={onPlay}
      onKeyDown={onPlay ? handleKeyDown : undefined}
    >
      <div className="relative w-4 h-3">
        {isActive ? (
          isPlaying ? (
            <PlayingIndicator className="text-pastel-700" />
          ) : (
            <span className="text-pastel-700">
              <Play size={12} />
            </span>
          )
        ) : (
          <Play
            size={12}
            className="text-pastel-400 absolute translate-x-1 -translate-y-3 opacity-0 group-hover:translate-y-0.5 group-hover:opacity-100 transition-all"
          />
        )}
      </div>

      {track.coverUrl ? (
        <img
          src={toCoverThumbnailUrl(track.coverUrl)}
          alt=""
          className="size-11 rounded-xl object-cover"
        />
      ) : (
        <div
          className={`size-11 ${track.color ?? 'bg-accent-pink/30'} rounded-xl`}
        />
      )}

      <div className="min-w-0 flex-1 leading-tight">
        <div className="overflow-hidden">
          <h3
            ref={titleRef}
            style={
              { '--marquee-distance': `${marqueeDistance}px` } as CSSProperties
            }
            className={cn(
              'whitespace-nowrap text-sm font-medium text-pastel-800 transition-transform duration-[2000ms] ease-linear',
              marqueeDistance > 0 &&
                'group-hover:-translate-x-[var(--marquee-distance)]',
            )}
          >
            {track.title}
          </h3>
        </div>
        <small className="block truncate text-xs font-medium text-pastel-400/60">
          {track.artist}
        </small>
      </div>

      {track.duration ? (
        <span className="text-xs text-pastel-400/50 font-medium ml-auto">
          {duration(track.duration)}
        </span>
      ) : null}

      <CloudStatusIcon status={cloudStatus} />

      {onToggleLike ? (
        <Tooltip label={isLiked ? 'Remover dos favoritos' : 'Favoritar'}>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onToggleLike()
            }}
            aria-label={isLiked ? 'Remover dos favoritos' : 'Favoritar'}
            className="text-pastel-400 hover:text-accent-pink-text"
          >
            <Heart
              size={16}
              weight={isLiked ? 'fill' : 'regular'}
              className={isLiked ? 'text-accent-pink-text' : undefined}
            />
          </button>
        </Tooltip>
      ) : null}

      {menuItems.length > 0 ? (
        <Tooltip label="Mais opções">
          <DropdownMenu
            trigger={<DotsThree size={16} className="text-pastel-500" />}
            items={menuItems}
            ariaLabel="Mais opções"
          />
        </Tooltip>
      ) : null}

      {/* <div className="w-full">
        <h3 className="text-wrap text-sm text-pastel-900 font-medium">{playlist.title}</h3>
        <small className="text-pastel-400/80">19 músicas</small>
      </div> */}
    </div>
  )
}
