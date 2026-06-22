import { Header } from '@renderer/components/header'
import { TrackCard } from '@renderer/components/track-card'
import { MOCK_LATEST } from '@renderer/mocks'

export function LikedPage() {
  return (
    <>
      <Header title="Suas Músicas Favoritas" />

      {/* Lista de músicas */}
      {/* Precisamos de um menu, com opções para adicionar a playlist */}
      <div className="w-full h-[calc(100dvh-80px)] px-10 space-y-1">
        {/* header */}
        {MOCK_LATEST.map((track, index) => (
          <TrackCard
            track={{
              ...track,
              color: track.playlist.color,
              order: index + 1,
            }}
            key={track.url}
          />
        ))}
      </div>
    </>
  )
}
