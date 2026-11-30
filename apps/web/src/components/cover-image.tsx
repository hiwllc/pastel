import type { CloudTrack } from '@pastel/shared'
import { MusicNote } from 'phosphor-react'
import { useEffect, useRef, useState } from 'react'
import { useDownloads } from '../downloads-context'
import { useLibrary } from '../library-context'
import { cn } from '../utils'

// Capa com URL assinada sob demanda: só pede quando entra na tela (listas
// longas não disparam centenas de pedidos de uma vez)
export function CoverImage({
  track,
  className,
}: {
  track: CloudTrack
  className?: string
}) {
  const { coverCache } = useLibrary()
  const { isDownloaded, localUrl } = useDownloads()
  const downloaded = isDownloaded(track.id)
  const ref = useRef<HTMLDivElement>(null)
  // Guardado junto com o id da faixa: o player e o mini player são o MESMO
  // componente trocando de faixa, e uma URL solta continuava mostrando a capa
  // da faixa anterior (bug real, visto no iPhone)
  const [loaded, setLoaded] = useState<{
    trackId: string
    url: string | null
  } | null>(null)
  const [failedFor, setFailedFor] = useState<string | null>(null)
  const url = !track.hasCover
    ? null
    : loaded?.trackId === track.id
      ? loaded.url
      : (coverCache?.peek(track.id) ?? null)
  const failed = failedFor === track.id

  useEffect(() => {
    if (!track.hasCover || !coverCache || url) return
    const element = ref.current
    if (!element) return

    let cancelled = false
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          // Baixada: a capa local (funciona offline); senão, a URL assinada
          const lookup = downloaded
            ? localUrl('cover', track.id).then(
                (found) => found ?? coverCache.get(track.id),
              )
            : coverCache.get(track.id)
          void lookup.then((found) => {
            if (!cancelled) setLoaded({ trackId: track.id, url: found })
          })
        }
      },
      { rootMargin: '200px' },
    )
    observer.observe(element)
    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [track.id, track.hasCover, coverCache, url, downloaded, localUrl])

  return (
    <div
      ref={ref}
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden bg-pastel-200 text-pastel-400',
        className,
      )}
    >
      {url && !failed ? (
        <img
          src={url}
          alt=""
          className="size-full object-cover"
          onError={() => setFailedFor(track.id)}
        />
      ) : (
        <MusicNote className="size-1/3" weight="fill" />
      )}
    </div>
  )
}
