import type { CloudTrack } from '@pastel/shared'
import { FilmStrip, ShareNetwork, X } from 'phosphor-react'
import { useEffect, useRef, useState } from 'react'
import { useDownloads } from '../downloads-context'
import { useLibrary } from '../library-context'
import { usePlayer } from '../player-context'
import { useSession } from '../session-context'
import { CLIP_SECONDS, clampClipStart, renderShareCard } from '../share-card'
import { formatDuration } from '../utils'

type Media = { file: File; url: string }

const toMedia = (file: File): Media => ({
  file,
  url: URL.createObjectURL(file),
})

const primaryButton =
  'flex w-full items-center justify-center gap-2 rounded-xl bg-pastel-900 px-4 py-3 font-medium text-pastel-50'
const secondaryButton =
  'flex w-full items-center justify-center gap-2 rounded-xl bg-pastel-200 px-4 py-3 font-medium text-pastel-900 disabled:opacity-60'

// O arquivo já está pronto quando o botão aparece: o iOS só abre o menu de
// compartilhar se ele for chamado direto do toque
function ShareButton({
  media,
  label,
  className,
}: {
  media: Media
  label: string
  className: string
}) {
  if (!navigator.canShare?.({ files: [media.file] })) {
    return (
      <a href={media.url} download={media.file.name} className={className}>
        Salvar {label}
      </a>
    )
  }
  return (
    <button
      type="button"
      // Cancelar o menu do sistema também rejeita: não é erro
      onClick={() =>
        void navigator.share({ files: [media.file] }).catch(() => {})
      }
      className={className}
    >
      <ShareNetwork size={20} />
      Compartilhar {label}
    </button>
  )
}

// Prévia do card, como imagem ou como vídeo com um trecho da faixa
export function ShareSheet({
  track,
  onClose,
}: {
  track: CloudTrack
  onClose: () => void
}) {
  const { api } = useSession()
  const { coverCache } = useLibrary()
  const { localUrl } = useDownloads()
  const { currentTime, isPlaying, toggle } = usePlayer()
  const trackSeconds = (track.durationMs ?? 0) / 1000

  const [card, setCard] = useState<Media | null>(null)
  const [failed, setFailed] = useState(false)
  const [video, setVideo] = useState<Media | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [videoError, setVideoError] = useState(false)
  // Começa no ponto que estava tocando ao abrir
  const [start, setStart] = useState(() =>
    clampClipStart(currentTime, trackSeconds),
  )
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    let cancelled = false

    const loadCover = async () => {
      if (!track.hasCover) return null
      const source =
        (await localUrl('cover', track.id)) ?? (await coverCache?.get(track.id))
      if (!source) return null
      // no-store: a capa que o <img> deixou no cache veio sem CORS, e o fetch
      // a recusaria. blob: (baixada) não passa pelo cache
      const response = await fetch(source, { cache: 'no-store' })
      return response.ok ? response.blob() : null
    }

    void loadCover()
      .catch(() => null)
      .then((cover) => renderShareCard(track, cover))
      .then((file) => {
        if (!cancelled) setCard(toMedia(file))
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })

    return () => {
      cancelled = true
    }
  }, [track, coverCache, localUrl])

  useEffect(
    () => () => {
      if (card) URL.revokeObjectURL(card.url)
    },
    [card],
  )
  useEffect(
    () => () => {
      if (video) URL.revokeObjectURL(video.url)
    },
    [video],
  )
  // Fechou no meio: para de codificar
  useEffect(() => () => abortRef.current?.abort(), [])

  const createVideo = async () => {
    if (!card || !api) return
    const controller = new AbortController()
    abortRef.current = controller
    setVideoError(false)
    setProgress(0)
    try {
      const local = await localUrl('audio', track.id)
      const audio = local
        ? await (await fetch(local)).blob()
        : (await api.streamUrl(track.id)).url
      const { renderShareVideo } = await import('../share-video')
      const file = await renderShareVideo({
        card: card.file,
        audio,
        start,
        duration:
          trackSeconds > 0
            ? Math.min(CLIP_SECONDS, trackSeconds)
            : CLIP_SECONDS,
        fileName: card.file.name.replace(/\.png$/, '.mp4'),
        signal: controller.signal,
        onProgress: setProgress,
      })
      if (!controller.signal.aborted) setVideo(toMedia(file))
    } catch {
      if (!controller.signal.aborted) setVideoError(true)
    } finally {
      if (!controller.signal.aborted) setProgress(null)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Compartilhar faixa"
      className="fixed inset-0 z-50 flex flex-col items-center gap-4 bg-pastel-50 px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]"
    >
      <button
        type="button"
        onClick={onClose}
        className="-mr-2 flex size-11 shrink-0 items-center justify-center self-end text-pastel-700"
        aria-label="Fechar"
      >
        <X size={24} />
      </button>

      <div className="flex min-h-0 flex-1 items-center justify-center">
        {video ? (
          // biome-ignore lint/a11y/useMediaCaption: música, não há legenda
          <video
            src={video.url}
            poster={card?.url}
            controls
            playsInline
            // A música do player e o trecho tocariam juntos
            onPlay={() => {
              if (isPlaying) toggle()
            }}
            className="max-h-full rounded-2xl shadow-xl shadow-pastel-900/20"
          />
        ) : card ? (
          <img
            src={card.url}
            alt={`Card de ${track.title}, de ${track.artist}`}
            className="max-h-full rounded-2xl shadow-xl shadow-pastel-900/20"
          />
        ) : (
          <p className="text-sm text-pastel-400">
            {failed ? 'Não deu pra gerar a imagem.' : 'Gerando a imagem…'}
          </p>
        )}
      </div>

      {card ? (
        <div className="w-full max-w-sm space-y-3">
          {trackSeconds > CLIP_SECONDS ? (
            <label className="block space-y-1 text-xs text-pastel-700">
              <span>
                Trecho do vídeo: {formatDuration(start * 1000)} a{' '}
                {formatDuration((start + CLIP_SECONDS) * 1000)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.floor(trackSeconds - CLIP_SECONDS)}
                value={start}
                disabled={progress !== null}
                onChange={(event) => {
                  setStart(Number(event.target.value))
                  // O vídeo pronto é do trecho anterior
                  setVideo(null)
                }}
                className="w-full accent-pastel-600"
              />
            </label>
          ) : null}

          {video ? (
            <ShareButton
              media={video}
              label="vídeo"
              className={primaryButton}
            />
          ) : (
            <button
              type="button"
              onClick={() => void createVideo()}
              disabled={progress !== null}
              className={secondaryButton}
            >
              <FilmStrip size={20} />
              {progress === null
                ? 'Criar vídeo com som'
                : `Criando o vídeo… ${Math.round(progress * 100)}%`}
            </button>
          )}
          {videoError ? (
            <p
              role="alert"
              className="text-center text-sm text-accent-pink-text"
            >
              Não deu pra criar o vídeo neste aparelho.
            </p>
          ) : null}

          <ShareButton
            media={card}
            label="imagem"
            className={video ? secondaryButton : primaryButton}
          />
        </div>
      ) : null}
    </div>
  )
}
