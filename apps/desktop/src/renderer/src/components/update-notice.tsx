import { useEffect, useState } from 'react'
import type { AvailableUpdate } from '../../../shared/update'
import { cn } from '../../../shared/utils'

type Props = {
  // Com o player na tela, o aviso fica acima dele
  isPlayerVisible: boolean
}

export function UpdateNotice({ isPlayerVisible }: Props) {
  const [update, setUpdate] = useState<AvailableUpdate | null>(null)

  useEffect(() => {
    const unsubscribe = window.api.update.onChanged(setUpdate)
    // A consulta pode ter terminado antes de esta tela existir
    void window.api.update.getAvailable().then(setUpdate)

    return unsubscribe
  }, [])

  if (!update) {
    return null
  }

  return (
    <output
      className={cn(
        'block fixed right-4 z-20 w-64 space-y-3 rounded-lg border border-pastel-300 bg-pastel-100 p-4 shadow-lg',
        isPlayerVisible ? 'bottom-28' : 'bottom-4',
      )}
    >
      <p className="text-sm text-pastel-700">
        Versão {update.version} disponível
      </p>

      <div className="flex gap-2 text-xs">
        {/* Abre no navegador (setWindowOpenHandler no main) */}
        <a
          href={update.url}
          target="_blank"
          rel="noreferrer"
          className="rounded-md bg-pastel-900 px-3 py-2 text-pastel-50 transition-colors hover:bg-pastel-800"
        >
          Baixar
        </a>
        <button
          type="button"
          onClick={() => void window.api.update.dismiss()}
          className="rounded-md px-3 py-2 text-pastel-500 transition-colors hover:bg-pastel-200 hover:text-pastel-700"
        >
          Agora não
        </button>
      </div>
    </output>
  )
}
