import { MagnifyingGlass } from 'phosphor-react'
import { useMemo, useState } from 'react'
import { EmptyState } from '../components/empty-state'
import { TrackRow } from '../components/track-row'
import { useLibrary } from '../library-context'
import { usePlayer } from '../player-context'

// Todas as faixas tocáveis, por título; a fila é a lista como está na tela
// (com a busca aplicada)
export function TracksPage() {
  const { tracks, isLoading } = useLibrary()
  const { play } = usePlayer()
  const [search, setSearch] = useState('')

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR')
    return term
      ? tracks.filter(
          (track) =>
            track.title.toLocaleLowerCase('pt-BR').includes(term) ||
            track.artist.toLocaleLowerCase('pt-BR').includes(term),
        )
      : tracks
  }, [tracks, search])

  if (!isLoading && tracks.length === 0) {
    return (
      <EmptyState title="Nada na nuvem ainda">
        No Pastelplay, use “Enviar pra nuvem” numa música ou “Sincronizar com a
        nuvem” numa playlist.
      </EmptyState>
    )
  }

  return (
    <div className="space-y-2">
      <label className="mx-2 flex items-center gap-2 rounded-xl bg-pastel-200/60 px-3 py-2 text-pastel-400">
        <MagnifyingGlass size={18} />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar por título ou artista"
          className="min-w-0 flex-1 bg-transparent text-base text-pastel-900 outline-none placeholder:text-pastel-400"
        />
      </label>
      <p className="px-3 text-xs text-pastel-400">
        {visible.length} {visible.length === 1 ? 'música' : 'músicas'}
      </p>
      <ul>
        {visible.map((track, index) => (
          <li
            key={track.id}
            className="[content-visibility:auto] [contain-intrinsic-size:auto_64px]"
          >
            <TrackRow
              track={track}
              onPlay={() => play(visible, index, { kind: 'library' })}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
