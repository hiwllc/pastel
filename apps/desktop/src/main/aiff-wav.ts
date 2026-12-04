import { createReadStream } from 'node:fs'
import { open } from 'node:fs/promises'
import { Readable } from 'node:stream'

const FORM_TAG = 'FORM'
const AIFF_FORM_TYPE = 'AIFF'
const COMM_TAG = 'COMM'
const SSND_TAG = 'SSND'
const WAV_HEADER_SIZE = 44
const COMM_SIZE = 18
const SUPPORTED_BIT_DEPTHS = new Set([8, 16, 24, 32])

export class UnsupportedAiffError extends Error {}

function decodeIeeeExtended80(buffer: Buffer, offset: number): number {
  const byte0 = buffer[offset] as number
  const byte1 = buffer[offset + 1] as number
  const sign = byte0 & 0x80 ? -1 : 1
  const exponent = ((byte0 & 0x7f) << 8) | byte1
  const mantissaHigh = buffer.readUInt32BE(offset + 2)
  const mantissaLow = buffer.readUInt32BE(offset + 6)

  if (exponent === 0 && mantissaHigh === 0 && mantissaLow === 0) {
    return 0
  }

  const mantissa = mantissaHigh * 2 ** 32 + mantissaLow

  return sign * mantissa * 2 ** (exponent - 16383 - 63)
}

export type AiffLayout = {
  channels: number
  sampleRate: number
  bitsPerSample: number
  // Onde o áudio começa no arquivo AIFF e quantos bytes ele tem
  dataOffset: number
  dataSize: number
}

type ReadAt = (offset: number, length: number) => Promise<Buffer>

// Lê só os cabeçalhos dos chunks, pulando o conteúdo: o áudio e a capa
// embutida somam dezenas de MB e não passam pela memória aqui
export async function parseAiffLayout(
  readAt: ReadAt,
  fileSize: number,
): Promise<AiffLayout> {
  const form = await readAt(0, 12)

  if (form.length < 12 || form.toString('ascii', 0, 4) !== FORM_TAG) {
    throw new UnsupportedAiffError(
      'Arquivo não é um AIFF válido (chunk FORM ausente).',
    )
  }

  const formType = form.toString('ascii', 8, 12)

  if (formType !== AIFF_FORM_TYPE) {
    throw new UnsupportedAiffError(
      `Variante de AIFF não suportada: ${formType}`,
    )
  }

  let offset = 12
  let format:
    | Pick<AiffLayout, 'channels' | 'sampleRate' | 'bitsPerSample'>
    | undefined
  let data: { offset: number; size: number } | undefined

  while (offset + 8 <= fileSize && !(format && data)) {
    const header = await readAt(offset, 8)

    if (header.length < 8) {
      break
    }

    const chunkId = header.toString('ascii', 0, 4)
    const chunkSize = header.readUInt32BE(4)
    const dataStart = offset + 8

    if (chunkId === COMM_TAG) {
      const comm = await readAt(dataStart, COMM_SIZE)

      if (comm.length < COMM_SIZE) {
        break
      }

      format = {
        channels: comm.readInt16BE(0),
        bitsPerSample: comm.readInt16BE(6),
        sampleRate: Math.round(decodeIeeeExtended80(comm, 8)),
      }
    } else if (chunkId === SSND_TAG) {
      // Arquivo cortado: vale o que existe no disco
      const end = Math.min(dataStart + chunkSize, fileSize)
      data = { offset: dataStart + 8, size: Math.max(0, end - dataStart - 8) }
    }

    offset = dataStart + chunkSize + (chunkSize % 2)
  }

  if (!format) {
    throw new UnsupportedAiffError('Chunk COMM ausente ou incompleto.')
  }

  if (!data) {
    throw new UnsupportedAiffError('Chunk SSND ausente.')
  }

  if (!SUPPORTED_BIT_DEPTHS.has(format.bitsPerSample)) {
    throw new UnsupportedAiffError(
      `Profundidade de bits não suportada: ${format.bitsPerSample}`,
    )
  }

  return {
    ...format,
    dataOffset: data.offset,
    dataSize: data.size - (data.size % (format.bitsPerSample / 8)),
  }
}

export async function readAiffLayout(path: string): Promise<AiffLayout> {
  const file = await open(path, 'r')

  try {
    const { size } = await file.stat()

    return await parseAiffLayout(async (offset, length) => {
      const buffer = Buffer.alloc(length)
      const { bytesRead } = await file.read(buffer, 0, length, offset)
      return buffer.subarray(0, bytesRead)
    }, size)
  } finally {
    await file.close()
  }
}

export function wavSize(layout: AiffLayout): number {
  return WAV_HEADER_SIZE + layout.dataSize
}

function buildWavHeader({
  channels,
  sampleRate,
  bitsPerSample,
  dataSize,
}: AiffLayout): Buffer {
  const blockAlign = channels * (bitsPerSample / 8)
  const header = Buffer.alloc(WAV_HEADER_SIZE)

  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + dataSize, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * blockAlign, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bitsPerSample, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(dataSize, 40)

  return header
}

// Big-endian (AIFF) pra little-endian (WAV). 8 bits muda de com sinal pra sem
function toWavSamples(samples: Buffer, bytesPerSample: number): Buffer {
  // Cópia: swap16/swap32 alteram o buffer e exigem memória alinhada pra usar o
  // caminho rápido
  const result = Buffer.from(samples)

  if (bytesPerSample === 2) {
    return result.swap16()
  }

  if (bytesPerSample === 4) {
    return result.swap32()
  }

  if (bytesPerSample === 1) {
    for (let i = 0; i < result.length; i += 1) {
      result[i] = (result[i] as number) ^ 0x80
    }

    return result
  }

  for (let i = 0; i + 2 < result.length; i += 3) {
    const first = result[i] as number
    result[i] = result[i + 2] as number
    result[i + 2] = first
  }

  return result
}

type OpenRange = (
  path: string,
  range: { start: number; end: number },
) => AsyncIterable<Buffer>

async function* wavRange(
  path: string,
  layout: AiffLayout,
  start: number,
  end: number,
  openRange: OpenRange,
): AsyncGenerator<Buffer> {
  if (start < WAV_HEADER_SIZE) {
    yield buildWavHeader(layout).subarray(start, end + 1)
  }

  if (end < WAV_HEADER_SIZE) {
    return
  }

  const bytesPerSample = layout.bitsPerSample / 8
  const from = Math.max(0, start - WAV_HEADER_SIZE)
  const to = end - WAV_HEADER_SIZE
  // O pedido pode começar ou terminar no meio de uma amostra, mas a troca de
  // bytes precisa dela inteira: lê alinhado e descarta as sobras
  const alignedFrom = from - (from % bytesPerSample)
  const alignedTo = to - (to % bytesPerSample) + bytesPerSample - 1
  let skip = from - alignedFrom
  let remaining = to - from + 1
  let carry: Buffer = Buffer.alloc(0)

  for await (const piece of openRange(path, {
    start: layout.dataOffset + alignedFrom,
    end: layout.dataOffset + alignedTo,
  })) {
    const bytes = carry.length > 0 ? Buffer.concat([carry, piece]) : piece
    const usable = bytes.length - (bytes.length % bytesPerSample)
    carry = bytes.subarray(usable)

    const output = toWavSamples(
      bytes.subarray(0, usable),
      bytesPerSample,
    ).subarray(skip, skip + remaining)
    skip = Math.max(0, skip - usable)
    remaining -= output.length

    if (output.length > 0) {
      yield output
    }
  }
}

// O WAV equivalente ao AIFF, só no intervalo pedido e convertido conforme o
// player consome: a faixa nunca fica inteira na memória
export function createWavStream(
  path: string,
  layout: AiffLayout,
  { start, end }: { start: number; end: number },
  openRange: OpenRange = (file, range) => createReadStream(file, range),
): Readable {
  return Readable.from(wavRange(path, layout, start, end, openRange), {
    objectMode: false,
  })
}
