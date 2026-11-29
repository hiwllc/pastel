import { EmptyPlaylist } from '@renderer/components/empty-playlist'
import { Header } from '@renderer/components/header'
import { ScanErrorNotice } from '@renderer/components/scan-error-notice'
import { TrackCard } from '@renderer/components/track-card'
import { useVirtualizer } from '@tanstack/react-virtual'
import { FolderOpen } from 'phosphor-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '../../../shared/utils'
import { useCloud } from '../cloud-context'
import { useLibrary } from '../library-context'
import { useMainScrollRef } from '../main-scroll-context'
import { usePlayer } from '../player-context'
import { useAddToPlaylistMenuItem } from '../use-add-to-playlist-menu-item'
import { useCloudMenuItems } from '../use-cloud-menu-items'

const ESTIMATED_ROW_HEIGHT = 64
const GENRE_CHIP_CLASS =
  'shrink-0 rounded-full border border-pastel-300 bg-pastel-100 px-3 py-1.5 text-xs text-pastel-600 transition-colors hover:bg-pastel-200'
const GENRE_CHIP_ACTIVE_CLASS =
  'border-pastel-600 bg-pastel-600 text-pastel-50 hover:bg-pastel-600'
const LOAD_MORE_THRESHOLD = 5

function formatScanPath(path: string): string {
  return path.split(/[/\\]/).filter(Boolean).slice(-2).join('/')
}

export function LibraryPage() {
  const {
    tracks,
    total,
    hasMore,
    isLoading,
    isLoadingMore,
    isScanning,
    scanProgress,
    search,
    setSearch,
    genre,
    setGenre,
    genres,
    error,
    scanFailedPaths,
    loadMore: loadMoreTracks,
    scan: selectDirectory,
    deleteTrack,
    toggleLiked,
  } = useLibrary()
  const { currentTrack, isPlaying, play } = usePlayer()
  const buildCloudItems = useCloudMenuItems()
  const { getStatus: getCloudStatus } = useCloud()
  const buildAddToPlaylistItem = useAddToPlaylistMenuItem()

  const mainScrollRef = useMainScrollRef()
  const listStartRef = useRef<HTMLDivElement>(null)
  const [scrollMargin, setScrollMargin] = useState(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measures scrollMargin whenever content above the list can change height, not because these values are read directly
  useLayoutEffect(() => {
    setScrollMargin(listStartRef.current?.offsetTop ?? 0)
  }, [error, isLoading, isScanning, tracks.length, genres.length])

  const virtualizer = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => mainScrollRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 8,
    scrollMargin,
  })
  const virtualItems = virtualizer.getVirtualItems()

  useEffect(() => {
    const lastItem = virtualItems[virtualItems.length - 1]

    if (!lastItem || !hasMore || isLoadingMore) {
      return
    }

    if (lastItem.index >= tracks.length - LOAD_MORE_THRESHOLD) {
      void loadMoreTracks()
    }
  }, [virtualItems, hasMore, isLoadingMore, tracks.length, loadMoreTracks])

  return (
    <>
      <Header
        title="Biblioteca"
        searchValue={search}
        onSearchChange={setSearch}
      />

      <div className="px-4 sm:px-6 md:px-10 pb-10">
        <div className="mb-6 flex items-center justify-between gap-4">
          <p className="text-xs text-pastel-400">
            {total} {total === 1 ? 'música' : 'músicas'}
          </p>

          {isScanning && scanProgress ? (
            <p
              className="truncate text-xs text-pastel-400"
              title={scanProgress.currentPath}
            >
              Indexando: {formatScanPath(scanProgress.currentPath)}
            </p>
          ) : null}

          {tracks.length > 0 ? (
            <button
              type="button"
              onClick={selectDirectory}
              disabled={isScanning}
              className="flex shrink-0 items-center gap-2 rounded-md bg-pastel-200 px-3 py-2 text-xs text-pastel-600 transition-colors hover:bg-pastel-300 disabled:opacity-60"
            >
              <FolderOpen size={14} />
              {isScanning ? 'Indexando...' : 'Adicionar pasta'}
            </button>
          ) : null}
        </div>

        {genres.length > 1 ? (
          <fieldset
            aria-label="Filtrar por gênero"
            className="mb-6 flex min-w-0 gap-2 overflow-x-auto pb-1"
          >
            <button
              type="button"
              onClick={() => setGenre(null)}
              aria-pressed={genre === null}
              className={cn(GENRE_CHIP_CLASS, {
                [GENRE_CHIP_ACTIVE_CLASS]: genre === null,
              })}
            >
              Todos
            </button>
            {genres.map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => setGenre(genre === item.name ? null : item.name)}
                aria-pressed={genre === item.name}
                className={cn(GENRE_CHIP_CLASS, {
                  [GENRE_CHIP_ACTIVE_CLASS]: genre === item.name,
                })}
              >
                {item.name}
                <span className="ml-1.5 opacity-60">{item.count}</span>
              </button>
            ))}
          </fieldset>
        ) : null}

        {error ? (
          <ScanErrorNotice
            error={error}
            failedPaths={scanFailedPaths}
            className="mb-4"
          />
        ) : null}

        {isLoading ? (
          <p className="text-sm text-pastel-400">Carregando biblioteca...</p>
        ) : null}

        {!isLoading && tracks.length === 0 && search ? (
          <div className="py-20 text-center">
            <p className="text-sm text-pastel-400">
              Nenhuma música encontrada para "{search}".
            </p>
          </div>
        ) : null}

        {!isLoading && tracks.length === 0 && !search ? (
          <div className="grid place-items-center py-20">
            <EmptyPlaylist
              isScanning={isScanning}
              onSelect={selectDirectory}
              currentFile={
                scanProgress ? formatScanPath(scanProgress.currentPath) : null
              }
            />
          </div>
        ) : null}

        {!isLoading && tracks.length > 0 ? (
          <div ref={listStartRef}>
            <div
              style={{
                height: virtualizer.getTotalSize(),
                position: 'relative',
                width: '100%',
              }}
            >
              {virtualItems.map((virtualItem) => {
                const track = tracks[virtualItem.index]

                return (
                  <div
                    key={track.id}
                    data-index={virtualItem.index}
                    ref={virtualizer.measureElement}
                    className="pb-px"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualItem.start - scrollMargin}px)`,
                    }}
                  >
                    <TrackCard
                      track={{
                        title: track.title,
                        artist: track.artist,
                        url: track.path,
                        coverUrl: track.coverUrl,
                        duration: track.duration,
                        order: virtualItem.index + 1,
                      }}
                      onPlay={() => play(track)}
                      isActive={currentTrack?.id === track.id}
                      isPlaying={isPlaying}
                      isLiked={track.likedAt !== null}
                      onToggleLike={() => toggleLiked(track.id)}
                      cloudStatus={getCloudStatus(track.id)}
                      menuItems={[
                        buildAddToPlaylistItem(track.id),
                        ...buildCloudItems(track.id),
                        {
                          key: 'delete',
                          label: 'Remover da biblioteca',
                          confirmLabel: 'Confirmar remoção?',
                          destructive: true,
                          onSelect: () => deleteTrack(track.id),
                        },
                      ]}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}

        {!isLoading && isLoadingMore ? (
          <p className="mt-4 text-center text-xs text-pastel-400">
            Carregando mais...
          </p>
        ) : null}
      </div>
    </>
  )
}
