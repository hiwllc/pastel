import {
  BlobSource,
  BufferTarget,
  CanvasSource,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  Input,
  MP3,
  MP4,
  Mp4OutputFormat,
  Output,
  UrlSource,
} from 'mediabunny'

// Vídeo do card com um trecho da faixa, montado no próprio celular. O áudio é
// COPIADO (o AAC do arquivo, sem recomprimir); só a imagem é codificada. Este
// módulo é carregado sob demanda: a biblioteca só pesa pra quem cria um vídeo

// Formato que o Instagram aceita sem reclamar
const FRAME_RATE = 30
const VIDEO_BITRATE = 2_500_000

export async function renderShareVideo({
  card,
  audio,
  start,
  duration,
  fileName,
  signal,
  onProgress,
}: {
  card: Blob
  // Arquivo baixado ou URL assinada (lê só o pedaço que precisa)
  audio: Blob | string
  start: number
  duration: number
  fileName: string
  signal: AbortSignal
  onProgress: (fraction: number) => void
}): Promise<File> {
  const input = new Input({
    formats: [MP4, MP3],
    source:
      typeof audio === 'string' ? new UrlSource(audio) : new BlobSource(audio),
  })
  const image = await createImageBitmap(card)
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')?.drawImage(image, 0, 0)
  image.close()

  const target = new BufferTarget()
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  })

  try {
    const track = await input.getPrimaryAudioTrack()
    const codec = await track?.getCodec()
    const decoderConfig = await track?.getDecoderConfig()
    if (!track || !codec || !decoderConfig) {
      throw new Error('Áudio não reconhecido')
    }

    const video = new CanvasSource(canvas, {
      codec: 'avc',
      bitrate: VIDEO_BITRATE,
      keyFrameInterval: 2,
    })
    const sound = new EncodedAudioPacketSource(codec)
    output.addVideoTrack(video, { frameRate: FRAME_RATE })
    output.addAudioTrack(sound)
    await output.start()

    const sink = new EncodedPacketSink(track)
    const first =
      (await sink.getKeyPacket(start)) ?? (await sink.getFirstPacket())
    if (!first) {
      throw new Error('Faixa sem áudio')
    }

    const addSound = async () => {
      for await (const packet of sink.packets(first)) {
        signal.throwIfAborted()
        const timestamp = packet.timestamp - first.timestamp
        if (timestamp >= duration) break
        await sound.add(packet.clone({ timestamp }), { decoderConfig })
      }
      sound.close()
    }
    const addVideo = async () => {
      const frames = Math.round(duration * FRAME_RATE)
      for (let frame = 0; frame < frames; frame++) {
        signal.throwIfAborted()
        await video.add(frame / FRAME_RATE, 1 / FRAME_RATE)
        onProgress((frame + 1) / frames)
      }
      video.close()
    }
    // Juntos: o arquivo intercala os dois, e um espera o outro
    await Promise.all([addSound(), addVideo()])
    await output.finalize()
  } catch (error) {
    await output.cancel().catch(() => {})
    throw error
  } finally {
    input.dispose()
  }

  if (!target.buffer) {
    throw new Error('Não deu pra gerar o vídeo')
  }
  return new File([target.buffer], fileName, { type: 'video/mp4' })
}
