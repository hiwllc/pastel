import { MagnifyingGlass } from 'phosphor-react'
import type { ChangeEvent } from 'react'

type Props = {
  title?: string
  searchValue?: string
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
}

export function Header({
  title = 'Bom Dia',
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Buscar por título ou artista',
}: Props) {
  const handleSearchChange = (event: ChangeEvent<HTMLInputElement>) => {
    onSearchChange?.(event.target.value)
  }

  return (
    <header className="w-full h-20 flex items-center justify-between gap-3 px-4 sm:px-6 md:px-10">
      {/* @todo get the user name */}
      <h3 className="shrink-0 font-medium text-pastel-400 truncate">{title}</h3>

      <form
        className="relative min-w-0 w-full max-w-[220px] sm:max-w-xs bg-pastel-200/50 rounded-2xl flex gap-2 items-center px-3 hover:bg-pastel-200 focus-within:bg-pastel-300"
        onSubmit={(event) => event.preventDefault()}
      >
        <MagnifyingGlass size={14} className="shrink-0 text-pastel-400" />
        <input
          {...(onSearchChange
            ? { value: searchValue ?? '', onChange: handleSearchChange }
            : {})}
          placeholder={onSearchChange ? searchPlaceholder : undefined}
          className="h-10 min-w-0 flex-1 text-xs font-medium text-pastel-400 focus-visible:outline-0 focus-visible:text-pastel-500"
        />
      </form>
    </header>
  )
}
