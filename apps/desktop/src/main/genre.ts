import { basename, dirname } from 'node:path'
import type { LibraryGenre } from '../shared/library'

// Gêneros múltiplos ficam colados numa coluna só (não normalizado, ver CLAUDE.md "Gênero da música")
export const GENRE_SEPARATOR = '; '

// Nome da pasta onde o arquivo está — usado como gênero quando a tag do arquivo
// vem vazia, já que é comum organizar a biblioteca em pastas por gênero
// (ex.: `Music Library/Trance/...`, `Music Library/Bass House/...`)
export function genreFromPath(path: string): string | null {
  const folder = basename(dirname(path)).trim()

  return folder && folder !== '.' && folder !== '/' ? folder : null
}

// Tag primeiro (deduplicada, sem vazios); pasta só quando não sobra nenhuma tag
export function resolveGenre(
  tagGenres: Array<string> | undefined,
  path: string,
): string | null {
  const fromTags = [
    ...new Set((tagGenres ?? []).map((genre) => genre.trim()).filter(Boolean)),
  ]

  return fromTags.length > 0
    ? fromTags.join(GENRE_SEPARATOR)
    : genreFromPath(path)
}

export function splitGenres(genre: string | null): Array<string> {
  if (!genre) {
    return []
  }

  return genre
    .split(';')
    .map((value) => value.trim())
    .filter(Boolean)
}

// Conta faixas por gênero individual (uma faixa "Trance; Progressive" conta
// nos dois), comparando sem diferenciar maiúsculas pra juntar "trance" e "Trance"
// sob o nome mais frequente
export function countGenres(
  rows: Array<{ genre: string | null }>,
): Array<LibraryGenre> {
  const byKey = new Map<
    string,
    { count: number; spellings: Map<string, number> }
  >()

  for (const row of rows) {
    for (const genre of new Set(splitGenres(row.genre))) {
      const key = genre.toLowerCase()
      const entry = byKey.get(key) ?? { count: 0, spellings: new Map() }
      entry.count += 1
      entry.spellings.set(genre, (entry.spellings.get(genre) ?? 0) + 1)
      byKey.set(key, entry)
    }
  }

  return [...byKey.values()]
    .map((entry) => ({
      name: [...entry.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0],
      count: entry.count,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}
