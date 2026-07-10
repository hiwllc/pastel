const FORM_TAG = 'FORM'
const AIFF_FORM_TYPE = 'AIFF'
const COMM_TAG = 'COMM'
const SSND_TAG = 'SSND'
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

function convertSamplesToLittleEndian(
  buffer: Buffer,
  bytesPerSample: number,
): Buffer {
  const result = Buffer.alloc(buffer.length)

  if (bytesPerSample === 1) {
    for (let i = 0; i < buffer.length; i += 1) {
      result[i] = (buffer[i] as number) ^ 0x80
    }

    return result
  }

  for (let i = 0; i < buffer.length; i += bytesPerSample) {
    for (let byteIndex = 0; byteIndex < bytesPerSample; byteIndex += 1) {
      result[i + byteIndex] = buffer[
        i + bytesPerSample - 1 - byteIndex
      ] as number
    }
  }

  return result
}

function buildWavBuffer({
  channels,
  sampleRate,
  bitsPerSample,
  pcmData,
}: {
  channels: number
  sampleRate: number
  bitsPerSample: number
  pcmData: Buffer
}): Buffer {
  const blockAlign = channels * (bitsPerSample / 8)
  const byteRate = sampleRate * blockAlign
  const header = Buffer.alloc(44)

  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + pcmData.length, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bitsPerSample, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(pcmData.length, 40)

  return Buffer.concat([header, pcmData])
}

export function transcodeAiffToWav(buffer: Buffer): Buffer {
  if (buffer.length < 12 || buffer.toString('ascii', 0, 4) !== FORM_TAG) {
    throw new UnsupportedAiffError(
      'Arquivo não é um AIFF válido (chunk FORM ausente).',
    )
  }

  const formType = buffer.toString('ascii', 8, 12)

  if (formType !== AIFF_FORM_TYPE) {
    throw new UnsupportedAiffError(
      `Variante de AIFF não suportada: ${formType}`,
    )
  }

  let offset = 12
  let channels: number | undefined
  let sampleSize: number | undefined
  let sampleRate: number | undefined
  let sampleData: Buffer | undefined

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4)
    const chunkSize = buffer.readUInt32BE(offset + 4)
    const dataStart = offset + 8

    if (chunkId === COMM_TAG) {
      channels = buffer.readInt16BE(dataStart)
      sampleSize = buffer.readInt16BE(dataStart + 6)
      sampleRate = Math.round(decodeIeeeExtended80(buffer, dataStart + 8))
    } else if (chunkId === SSND_TAG) {
      const soundDataStart = dataStart + 8
      sampleData = buffer.subarray(soundDataStart, dataStart + chunkSize)
    }

    offset = dataStart + chunkSize + (chunkSize % 2)
  }

  if (
    channels === undefined ||
    sampleSize === undefined ||
    sampleRate === undefined
  ) {
    throw new UnsupportedAiffError('Chunk COMM ausente ou incompleto.')
  }

  if (!sampleData) {
    throw new UnsupportedAiffError('Chunk SSND ausente.')
  }

  if (!SUPPORTED_BIT_DEPTHS.has(sampleSize)) {
    throw new UnsupportedAiffError(
      `Profundidade de bits não suportada: ${sampleSize}`,
    )
  }

  const bytesPerSample = sampleSize / 8
  const pcmData = convertSamplesToLittleEndian(sampleData, bytesPerSample)

  return buildWavBuffer({
    channels,
    sampleRate,
    bitsPerSample: sampleSize,
    pcmData,
  })
}
