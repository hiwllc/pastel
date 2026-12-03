import { dirname } from 'node:path'

// Sobe pelos pais em vez de comparar prefixo de texto: "/music" não é pai de
// "/music-old", e funciona igual na raiz do disco e no Windows
function hasAncestorIn(path: string, folders: Set<string>): boolean {
  let current = path
  let parent = dirname(current)

  while (parent !== current) {
    if (folders.has(parent)) {
      return true
    }

    current = parent
    parent = dirname(current)
  }

  return false
}

export function isInsideFolder(path: string, folder: string): boolean {
  return hasAncestorIn(path, new Set([folder]))
}

// O scan é recursivo: uma pasta dentro de outra da lista seria lida duas vezes
export function removeNestedFolders(folders: Array<string>): Array<string> {
  const unique = new Set(folders)

  return [...unique].filter((folder) => !hasAncestorIn(folder, unique))
}

// Instalações de antes de as pastas serem salvas: usa as pastas que têm faixas
// indexadas. Não sobe até o pai comum, que poderia ser a pasta do usuário
// inteira; tudo dentro das pastas devolvidas já tinha sido escaneado
export function inferLibraryFolders(trackPaths: Array<string>): Array<string> {
  return removeNestedFolders(trackPaths.map((path) => dirname(path)))
}
