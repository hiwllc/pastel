import { DotsThree, Play } from 'phosphor-react'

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
}

function duration(ms: number) {
  const total = Math.floor(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60

  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

export function TrackCard({ track }: Props) {
  return (
    <div
      className="flex group gap-3 items-center p-2 px-4 hover:bg-pastel-200/60 rounded-xl transition-colors"
      key={track.url}
    >
      <div className="relative w-4 h-3">
        {/* @todo aqui vamos precisar consultar o status de playing */}
        <Play
          size={12}
          className="text-pastel-400 absolute translate-x-1 -translate-y-3 opacity-0 group-hover:translate-y-0.5 group-hover:opacity-100 transition-all"
        />
      </div>

      {track.coverUrl ? (
        <img
          src={track.coverUrl}
          alt=""
          className="size-11 rounded-xl object-cover"
        />
      ) : (
        <div
          className={`size-11 ${track.color ?? 'bg-accent-pink/30'} rounded-xl`}
        />
      )}

      <div className="leading-tight">
        <h3 className="text-sm font-medium text-pastel-800">{track.title}</h3>
        <small className="text-xs font-medium text-pastel-400/60">
          {track.artist}
        </small>
      </div>

      {track.duration ? (
        <span className="text-xs text-pastel-400/50 font-medium ml-auto">
          {duration(track.duration)}
        </span>
      ) : null}

      <button type="button">
        <DotsThree size={16} className="text-pastel-500" />
      </button>

      {/* <div className="w-full">
        <h3 className="text-wrap text-sm text-pastel-900 font-medium">{playlist.title}</h3>
        <small className="text-pastel-400/80">19 músicas</small>
      </div> */}
    </div>
  )
}
