import { describe, expect, it } from 'vitest'
import { transcodeAiffToWav, UnsupportedAiffError } from './aiff-transcoder'

const SAMPLE_RATE_44100 = Buffer.from([
  0x40, 0x0e, 0xac, 0x44, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
])
const SAMPLE_RATE_48000 = Buffer.from([
  0x40, 0x0e, 0xbb, 0x80, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
])

function buildAiffBuffer({
  formType = 'AIFF',
  channels,
  sampleRateBytes,
  bitsPerSample,
  sampleDataBytes,
  extraChunk,
}: {
  formType?: string
  channels: number
  sampleRateBytes: Buffer
  bitsPerSample: number
  sampleDataBytes: Buffer
  extraChunk?: Buffer
}): Buffer {
  const bytesPerSample = bitsPerSample / 8
  const numSampleFrames = Math.floor(
    sampleDataBytes.length / (bytesPerSample * channels),
  )

  const comm = Buffer.alloc(8 + 18)
  comm.write('COMM', 0, 'ascii')
  comm.writeUInt32BE(18, 4)
  comm.writeInt16BE(channels, 8)
  comm.writeUInt32BE(numSampleFrames, 10)
  comm.writeInt16BE(bitsPerSample, 14)
  sampleRateBytes.copy(comm, 16)

  const ssndDataSize = 8 + sampleDataBytes.length
  const ssnd = Buffer.alloc(8 + ssndDataSize)
  ssnd.write('SSND', 0, 'ascii')
  ssnd.writeUInt32BE(ssndDataSize, 4)
  ssnd.writeUInt32BE(0, 8)
  ssnd.writeUInt32BE(0, 12)
  sampleDataBytes.copy(ssnd, 16)

  const chunks = [comm, extraChunk, ssnd].filter((chunk): chunk is Buffer =>
    Boolean(chunk),
  )
  const body = Buffer.concat([Buffer.from(formType, 'ascii'), ...chunks])

  const form = Buffer.alloc(8)
  form.write('FORM', 0, 'ascii')
  form.writeUInt32BE(body.length, 4)

  return Buffer.concat([form, body])
}

describe('aiff transcoder', () => {
  it('transcodes a minimal 16-bit AIFF into a playable WAV buffer', () => {
    const aiff = buildAiffBuffer({
      channels: 1,
      sampleRateBytes: SAMPLE_RATE_44100,
      bitsPerSample: 16,
      sampleDataBytes: Buffer.from([0x01, 0x00, 0x7f, 0xff]),
    })

    const wav = transcodeAiffToWav(aiff)

    expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE')
    expect(wav.readUInt16LE(22)).toBe(1)
    expect(wav.readUInt32LE(24)).toBe(44100)
    expect(wav.readUInt16LE(34)).toBe(16)
    expect(wav.subarray(44)).toEqual(Buffer.from([0x00, 0x01, 0xff, 0x7f]))
  })

  it('decodes a 48000 Hz sample rate from its 80-bit extended float encoding', () => {
    const aiff = buildAiffBuffer({
      channels: 2,
      sampleRateBytes: SAMPLE_RATE_48000,
      bitsPerSample: 16,
      sampleDataBytes: Buffer.from([0x00, 0x00, 0x00, 0x00]),
    })

    const wav = transcodeAiffToWav(aiff)

    expect(wav.readUInt32LE(24)).toBe(48000)
  })

  it('converts signed 8-bit AIFF samples to unsigned WAV samples', () => {
    const aiff = buildAiffBuffer({
      channels: 1,
      sampleRateBytes: SAMPLE_RATE_44100,
      bitsPerSample: 8,
      sampleDataBytes: Buffer.from([0x00, 0xff]),
    })

    const wav = transcodeAiffToWav(aiff)

    expect(wav.subarray(44)).toEqual(Buffer.from([0x80, 0x7f]))
  })

  it('correctly skips an odd-length chunk between COMM and SSND (IFF padding)', () => {
    const extraChunk = Buffer.concat([
      Buffer.from('ANNO', 'ascii'),
      (() => {
        const size = Buffer.alloc(4)
        size.writeUInt32BE(3, 0)
        return size
      })(),
      Buffer.from([0x41, 0x42, 0x43]),
      Buffer.from([0x00]),
    ])
    const aiff = buildAiffBuffer({
      channels: 1,
      sampleRateBytes: SAMPLE_RATE_44100,
      bitsPerSample: 16,
      sampleDataBytes: Buffer.from([0x00, 0x10]),
      extraChunk,
    })

    const wav = transcodeAiffToWav(aiff)

    expect(wav.subarray(44)).toEqual(Buffer.from([0x10, 0x00]))
  })

  it('rejects compressed AIFC containers instead of producing garbled audio', () => {
    const aiff = buildAiffBuffer({
      formType: 'AIFC',
      channels: 1,
      sampleRateBytes: SAMPLE_RATE_44100,
      bitsPerSample: 16,
      sampleDataBytes: Buffer.from([0x00, 0x00]),
    })

    expect(() => transcodeAiffToWav(aiff)).toThrow(UnsupportedAiffError)
  })

  it('rejects unsupported bit depths', () => {
    const aiff = buildAiffBuffer({
      channels: 1,
      sampleRateBytes: SAMPLE_RATE_44100,
      bitsPerSample: 12,
      sampleDataBytes: Buffer.from([0x00, 0x00]),
    })

    expect(() => transcodeAiffToWav(aiff)).toThrow(UnsupportedAiffError)
  })
})
