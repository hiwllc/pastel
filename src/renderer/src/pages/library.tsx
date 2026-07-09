import { EmptyPlaylist } from '@renderer/components/empty-playlist'
import { Header } from '@renderer/components/header'
import { TrackCard } from '@renderer/components/track-card'
import { FolderOpen } from 'phosphor-react'
import { useCallback, useEffect, useState } from 'react'
import type { LibraryTrack } from '../../../shared/library'

const PAGE_SIZE = 50

export function LibraryPage() {
  const [tracks, setTracks] = useState<Array<LibraryTrack>>([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [isScanning, setIsScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadTracks = useCallback(async () => {
    try {
      setError(null)
      const result = await window.api.library.list({
        limit: PAGE_SIZE,
        offset: 0,
      })
      setTracks(result.tracks)
      setTotal(result.total)
    } catch {
      setError('Não foi possível carregar sua biblioteca.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  const loadMoreTracks = useCallback(async () => {
    try {
      setIsLoadingMore(true)
      setError(null)
      const result = await window.api.library.list({
        limit: PAGE_SIZE,
        offset: tracks.length,
      })
      setTracks((current) => [...current, ...result.tracks])
      setTotal(result.total)
    } catch {
      setError('Não foi possível carregar mais músicas.')
    } finally {
      setIsLoadingMore(false)
    }
  }, [tracks.length])

  useEffect(() => {
    void loadTracks()
  }, [loadTracks])

  const selectDirectory = async () => {
    try {
      setIsScanning(true)
      setError(null)
      const result = await window.api.library.scan()

      if (!result.cancelled) {
        await loadTracks()

        if (result.failed > 0) {
          setError(
            `${result.failed} arquivo(s) não puderam ser lidos durante a importação.`,
          )
        }
      }
    } catch {
      setError('Não foi possível indexar essa pasta.')
    } finally {
      setIsScanning(false)
    }
  }

  const hasMore = tracks.length < total

  return (
    <>
      <Header title="Biblioteca" />

      <div className="w-full min-h-[calc(100dvh-80px)] px-10 pb-10">
        <div className="flex items-center justify-between mb-6">
          <p className="text-xs text-pastel-400">
            {total} {total === 1 ? 'música' : 'músicas'}
          </p>

          {tracks.length > 0 ? (
            <button
              type="button"
              onClick={selectDirectory}
              disabled={isScanning}
              className="flex items-center gap-2 rounded-md bg-pastel-200 px-3 py-2 text-xs text-pastel-600 transition-colors hover:bg-pastel-300 disabled:opacity-60"
            >
              <FolderOpen size={14} />
              {isScanning ? 'Indexando...' : 'Adicionar pasta'}
            </button>
          ) : null}
        </div>

        {error ? (
          <p className="mb-4 rounded-lg bg-accent-pink/20 px-4 py-3 text-xs text-pastel-700">
            {error}
          </p>
        ) : null}

        {isLoading ? (
          <p className="text-sm text-pastel-400">Carregando biblioteca...</p>
        ) : null}

        {!isLoading && tracks.length === 0 ? (
          <div className="grid min-h-[55vh] place-items-center">
            <EmptyPlaylist isScanning={isScanning} onSelect={selectDirectory} />
          </div>
        ) : null}

        {!isLoading && tracks.length > 0 ? (
          <div className="space-y-1">
            {tracks.map((track, index) => (
              <TrackCard
                track={{
                  title: track.title,
                  artist: track.artist,
                  url: track.path,
                  coverUrl: track.coverUrl,
                  duration: track.duration,
                  order: index + 1,
                }}
                key={track.id}
              />
            ))}
          </div>
        ) : null}

        {!isLoading && hasMore ? (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={loadMoreTracks}
              disabled={isLoadingMore}
              className="rounded-md bg-pastel-200 px-4 py-2 text-xs text-pastel-600 transition-colors hover:bg-pastel-300 disabled:opacity-60"
            >
              {isLoadingMore ? 'Carregando...' : 'Carregar mais'}
            </button>
          </div>
        ) : null}
      </div>
    </>
  )
}
