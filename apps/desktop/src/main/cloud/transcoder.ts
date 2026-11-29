import type { ChildProcess } from 'node:child_process'

type SpawnLike = (command: string, args: Array<string>) => ChildProcess

// AAC 192 kbps em .m4a: toca nativo no iOS/Android e cabe nos 10 GB gratuitos
// do R2. +faststart move o índice (moov) pro começo do arquivo, senão o
// <audio> precisaria baixar até o fim antes de começar a tocar.
export function buildTranscodeArgs(
  input: string,
  output: string,
): Array<string> {
  return [
    '-y',
    '-i',
    input,
    '-vn',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    output,
  ]
}

// No app empacotado o binário fica em app.asar.unpacked (asarUnpack no
// electron-builder.yml): dentro do .asar não dá pra executar
export function resolveFfmpegPath(rawPath: string | null): string {
  if (!rawPath) {
    throw new Error('ffmpeg não encontrado pra este sistema operacional.')
  }
  return rawPath.replace('app.asar', 'app.asar.unpacked')
}

export function createTranscoder({
  ffmpegPath,
  spawn,
}: {
  ffmpegPath: string
  spawn: SpawnLike
}) {
  return (input: string, output: string): Promise<void> =>
    new Promise((resolve, reject) => {
      const child = spawn(ffmpegPath, buildTranscodeArgs(input, output))
      let stderr = ''

      child.stderr?.on('data', (chunk: Buffer) => {
        stderr = (stderr + chunk.toString()).slice(-2000)
      })
      child.on('error', reject)
      child.on('close', (code) => {
        if (code === 0) {
          resolve()
        } else {
          reject(
            new Error(
              `ffmpeg saiu com código ${code}: ${stderr.trim().split('\n').at(-1) ?? ''}`,
            ),
          )
        }
      })
    })
}

export type Transcode = ReturnType<typeof createTranscoder>
