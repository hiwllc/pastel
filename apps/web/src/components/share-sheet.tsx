import type { CloudTrack } from '@pastel/shared'
import { ShareNetwork, X } from 'phosphor-react'
import { useEffect, useState } from 'react'
import { useDownloads } from '../downloads-context'
import { useLibrary } from '../library-context'
import { renderShareCard } from '../share-card'

const canShareFile = (file: File) =>
  navigator.canShare?.({ files: [file] }) ?? false

// Prévia do card + botão de compartilhar. O card é gerado ANTES do toque em
// "Compartilhar": o iOS só abre o menu se ele for chamado direto do toque
export function ShareSheet({
  track,
  onClose,
}: {
  track: CloudTrack
  onClose: () => void
}) {
  const { coverCache } = useLibrary()
  const { localUrl } = useDownloads()
  const [card, setCard] = useState<{ file: File; url: string } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    let url: string | null = null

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
        if (cancelled) return
        url = URL.createObjectURL(file)
        setCard({ file, url })
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })

    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [track, coverCache, localUrl])

  const buttonClass =
    'flex w-full max-w-sm items-center justify-center gap-2 rounded-xl bg-pastel-900 px-4 py-3 font-medium text-pastel-50'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Compartilhar faixa"
      className="fixed inset-0 z-50 flex flex-col items-center gap-5 bg-pastel-50 px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]"
    >
      <button
        type="button"
        onClick={onClose}
        className="-mr-2 flex size-11 items-center justify-center self-end text-pastel-700"
        aria-label="Fechar"
      >
        <X size={24} />
      </button>

      <div className="flex min-h-0 flex-1 items-center justify-center">
        {card ? (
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
        canShareFile(card.file) ? (
          <button
            type="button"
            // Cancelar o menu do sistema também rejeita: não é erro
            onClick={() =>
              void navigator.share({ files: [card.file] }).catch(() => {})
            }
            className={buttonClass}
          >
            <ShareNetwork size={20} />
            Compartilhar
          </button>
        ) : (
          <a href={card.url} download={card.file.name} className={buttonClass}>
            Salvar imagem
          </a>
        )
      ) : null}
    </div>
  )
}
