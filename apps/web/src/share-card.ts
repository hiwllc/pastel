import type { CloudTrack } from '@pastel/shared'

// Imagem 9:16 da faixa (formato dos Stories) desenhada no próprio celular
export const CARD_WIDTH = 1080
export const CARD_HEIGHT = 1920

const COVER_SIZE = 840
// Capa + textos no meio, longe das bordas que o Instagram cobre
const COVER_TOP = 420
const MARGIN = (CARD_WIDTH - COVER_SIZE) / 2
const FONT = 'Poppins, ui-sans-serif, system-ui, sans-serif'

// Quebra em até `maxLines` linhas; o que não couber termina em reticências
export function wrapText(
  text: string,
  maxWidth: number,
  maxLines: number,
  measure: (value: string) => number,
): Array<string> {
  const ellipsize = (value: string) => {
    let cut = value
    while (cut.length > 0 && measure(`${cut}…`) > maxWidth) {
      cut = cut.slice(0, -1)
    }
    return `${cut.trimEnd()}…`
  }

  const words = text.split(/\s+/).filter(Boolean)
  const lines: Array<string> = []
  let line = ''
  for (const [index, word] of words.entries()) {
    const candidate = line ? `${line} ${word}` : word
    if (measure(candidate) <= maxWidth) {
      line = candidate
      continue
    }
    if (lines.length === maxLines - 1) {
      const rest = [line, ...words.slice(index)].filter(Boolean).join(' ')
      return [...lines, ellipsize(rest)]
    }
    if (line) {
      lines.push(line)
    }
    // Uma palavra sozinha maior que a linha
    line = measure(word) > maxWidth ? ellipsize(word) : word
  }
  return line ? [...lines, line] : lines
}

// Duração do trecho no vídeo (um Story sem cortes)
export const CLIP_SECONDS = 15

// Começo do trecho: onde a música está, sem passar do fim dela
export const clampClipStart = (seconds: number, trackSeconds: number) =>
  Math.floor(Math.max(0, Math.min(seconds, trackSeconds - CLIP_SECONDS)))

// "Above & Beyond – Sun & Moon" → "above-beyond-sun-moon.png"
export function cardFileName(track: Pick<CloudTrack, 'title' | 'artist'>) {
  const slug = `${track.artist} ${track.title}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  return `${slug || 'pastel'}.png`
}

function drawCover(
  context: CanvasRenderingContext2D,
  image: ImageBitmap,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  // Como object-fit: cover
  const scale = Math.max(width / image.width, height / image.height)
  const sourceWidth = width / scale
  const sourceHeight = height / scale
  context.drawImage(
    image,
    (image.width - sourceWidth) / 2,
    (image.height - sourceHeight) / 2,
    sourceWidth,
    sourceHeight,
    x,
    y,
    width,
    height,
  )
}

function drawBackground(
  context: CanvasRenderingContext2D,
  cover: ImageBitmap | null,
) {
  if (cover) {
    // Desfoque reduzindo a capa e ampliando de volta: o `filter: blur` do
    // canvas não existe em todo Safari
    const small = document.createElement('canvas')
    small.width = 9
    small.height = 16
    const smallContext = small.getContext('2d')
    if (smallContext) {
      smallContext.imageSmoothingQuality = 'high'
      drawCover(smallContext, cover, 0, 0, small.width, small.height)
      context.imageSmoothingQuality = 'high'
      context.drawImage(small, 0, 0, CARD_WIDTH, CARD_HEIGHT)
    }
    context.fillStyle = 'rgba(28, 22, 38, 0.6)'
  } else {
    const gradient = context.createLinearGradient(0, 0, 0, CARD_HEIGHT)
    gradient.addColorStop(0, '#6b4f8a')
    gradient.addColorStop(1, '#1c1626')
    context.fillStyle = gradient
  }
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)
}

export async function renderShareCard(
  track: CloudTrack,
  coverBlob: Blob | null,
): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('Canvas indisponível')
  }

  // Sem a fonte carregada o canvas usaria outra, sem avisar (offline: segue)
  await Promise.all([
    document.fonts?.load(`600 68px Poppins`),
    document.fonts?.load(`400 46px Poppins`),
  ]).catch(() => {})
  // Capa que não decodifica: card sem capa
  const cover = coverBlob
    ? await createImageBitmap(coverBlob).catch(() => null)
    : null

  drawBackground(context, cover)

  context.save()
  context.shadowColor = 'rgba(0, 0, 0, 0.45)'
  context.shadowBlur = 80
  context.shadowOffsetY = 30
  context.fillStyle = '#3d2d52'
  context.beginPath()
  context.roundRect(MARGIN, COVER_TOP, COVER_SIZE, COVER_SIZE, 48)
  context.fill()
  context.restore()

  context.save()
  context.beginPath()
  context.roundRect(MARGIN, COVER_TOP, COVER_SIZE, COVER_SIZE, 48)
  context.clip()
  if (cover) {
    drawCover(context, cover, MARGIN, COVER_TOP, COVER_SIZE, COVER_SIZE)
  } else {
    context.fillStyle = '#b090d0'
    context.font = `600 320px ${FONT}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText('♪', CARD_WIDTH / 2, COVER_TOP + COVER_SIZE / 2)
  }
  context.restore()

  const measure = (value: string) => context.measureText(value).width
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  let y = COVER_TOP + COVER_SIZE + 130

  context.fillStyle = '#ffffff'
  context.font = `600 68px ${FONT}`
  for (const line of wrapText(track.title, COVER_SIZE, 2, measure)) {
    context.fillText(line, MARGIN, y)
    y += 84
  }
  context.fillStyle = 'rgba(255, 255, 255, 0.75)'
  context.font = `400 46px ${FONT}`
  for (const line of wrapText(track.artist, COVER_SIZE, 1, measure)) {
    context.fillText(line, MARGIN, y)
  }

  cover?.close()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  )
  if (!blob) {
    throw new Error('Não deu pra gerar a imagem')
  }
  return new File([blob], cardFileName(track), { type: 'image/png' })
}
