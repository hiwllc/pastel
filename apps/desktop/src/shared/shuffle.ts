// Ordem aleatória a partir de uma faixa: ela vem primeiro e o resto é
// embaralhado (Fisher-Yates), então nenhuma repete antes de a fila acabar e
// "anterior" volta pela mesma ordem. Mesma regra do PWA (apps/web/src/queue.ts)
export function shuffledFrom<T>(
  list: Array<T>,
  startIndex: number,
  random: () => number = Math.random,
): Array<T> {
  const first = list[startIndex]
  if (first === undefined) {
    return [...list]
  }
  const rest = list.filter((_, index) => index !== startIndex)
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  return [first, ...rest]
}
