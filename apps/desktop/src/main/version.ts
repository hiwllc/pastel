const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/

function compareIdentifiers(a: string, b: string): number {
  const isNumericA = /^\d+$/.test(a)
  const isNumericB = /^\d+$/.test(b)

  if (isNumericA && isNumericB) {
    return Number(a) - Number(b)
  }

  // Número vem antes de texto (regra do semver)
  if (isNumericA !== isNumericB) {
    return isNumericA ? -1 : 1
  }

  return a === b ? 0 : a < b ? -1 : 1
}

// Ordem do semver: beta.10 é mais nova que beta.9, e 0.1.0 que 0.1.0-beta.10.
// Versão que não dá pra ler nunca é considerada mais nova
export function isNewerVersion(candidate: string, current: string): boolean {
  const a = VERSION.exec(candidate)
  const b = VERSION.exec(current)

  if (!a || !b) {
    return false
  }

  for (const index of [1, 2, 3]) {
    const difference = Number(a[index]) - Number(b[index])

    if (difference !== 0) {
      return difference > 0
    }
  }

  const prereleaseA = a[4]
  const prereleaseB = b[4]

  if (!prereleaseA || !prereleaseB) {
    return !prereleaseA && Boolean(prereleaseB)
  }

  const identifiersA = prereleaseA.split('.')
  const identifiersB = prereleaseB.split('.')

  for (const [index, identifier] of identifiersA.entries()) {
    const other = identifiersB[index]

    if (other === undefined) {
      return true
    }

    const difference = compareIdentifiers(identifier, other)

    if (difference !== 0) {
      return difference > 0
    }
  }

  return false
}
