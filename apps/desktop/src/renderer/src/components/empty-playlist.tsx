import { FolderOpen } from 'phosphor-react'

type Props = {
  isScanning: boolean
  onSelect: () => void
  currentFile?: string | null
}

export function EmptyPlaylist({ isScanning, onSelect, currentFile }: Props) {
  return (
    <div className="flex flex-col items-center gap-5 w-full max-w-sm">
      <div className="size-24 block rounded-3xl bg-pastel-200/60" />
      <h2 className="text-xl text-pastel-900">Onde estão suas músicas</h2>
      <p className="text-center text-pretty text-pastel-500">
        Selecione uma pasta e o Pastel vai ler tudo automaticamente, sem copiar
        nenhum arquivo.
      </p>

      <button
        type="button"
        onClick={onSelect}
        disabled={isScanning}
        className="w-full flex items-center justify-center gap-2 text-sm p-2 px-3 bg-pastel-300/20 rounded-md text-pastel-600 group hover:bg-pastel-300 hover:text-pastel-700 transition-all"
      >
        <FolderOpen size={16} className="group-hover:-translate-x-0.5" />
        {isScanning ? 'Indexando músicas...' : 'Selecionar pasta'}
      </button>

      {isScanning && currentFile ? (
        <p
          className="w-full truncate text-center text-xs text-pastel-400"
          title={currentFile}
        >
          {currentFile}
        </p>
      ) : null}
    </div>
  )
}
