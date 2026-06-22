import { Header } from "@renderer/components/header";
import { TrackCard } from "@renderer/components/track-card";
import { MOCK_LATEST } from "@renderer/mocks";

export function LibraryPage() {
  return (
    <>
      <Header title="Biblioteca" />

      {/* Lista de músicas */}
      {/* Precisamos de um menu, com opções para adicionar a playlist */}
      <div className="w-full h-[calc(100dvh-80px)] px-10 space-y-1">
        {/* header */}
        {MOCK_LATEST.map((track, index) => (
          <TrackCard track={{...track, order: index + 1}} key={track.url} />
        ))}
      </div>
    </>
  )
}
