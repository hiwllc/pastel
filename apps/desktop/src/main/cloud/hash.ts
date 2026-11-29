import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'

// SHA-256 do arquivo ORIGINAL (não do comprimido): é o id da faixa na nuvem.
// Lido em stream pra não carregar um AIFF de 60 MB inteiro na memória.
export function hashFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')))
  })
}
