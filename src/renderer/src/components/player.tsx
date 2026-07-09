import type { TrackItem } from '@renderer/mocks'
import { Pause, SkipBack, SkipForward, SpeakerLow } from 'phosphor-react'

type Props = {
  track: TrackItem
}

export function Player({ track }: Props) {
  return (
    <div className="fixed flex justify-between space-x-14 items-center px-4 py-6 bottom-0 bg-pastel-100 border-t border-t-pastel-300 w-[calc(100%-240px)]">
      {/* Track Info */}
      <div className="flex gap-2 items-center">
        <div className={`size-11 ${track.playlist.color} rounded-xl`} />

        <div className="leading-px">
          <h3 className="text-sm font-medium text-pastel-800">{track.title}</h3>
          <small className="text-xs font-medium text-pastel-400/60">
            {track.artist}
          </small>
        </div>
      </div>

      {/* Player */}
      <div className="flex-1 w-full max-w-sm">
        {/* controls */}
        <div className="space-y-2">
          <div className="flex items-center justify-evenly">
            <button
              type="button"
              className="text-pastel-600 hover:text-pastel-300"
            >
              <SkipBack size={16} />
            </button>

            <button
              type="button"
              className="text-pastel-600 hover:text-pastel-300"
            >
              <Pause size={20} />
              {/* <Play size={20} /> */}
            </button>

            <button
              type="button"
              className="text-pastel-600 hover:text-pastel-300"
            >
              <SkipForward size={16} />
            </button>
          </div>

          <div className="w-full flex items-center gap-2">
            <span className="text-xs text-pastel-500">1:26</span>
            <div className="w-full h-1.5 bg-pastel-300 rounded-md">
              <div className="h-1.5 bg-pastel-900/80 rounded-md w-[32%]" />
            </div>
            <span className="text-xs text-pastel-500">2:30</span>
          </div>
        </div>
      </div>

      {/* Volume */}
      <div className="flex items-center w-32">
        <SpeakerLow size={16} />
        <div className="w-full h-1.5 bg-pastel-300 rounded-md">
          <div className="h-1.5 bg-pastel-900/40 rounded-md w-[32%]" />
        </div>
      </div>
    </div>
  )
}
