import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import {
  buildTranscodeArgs,
  createTranscoder,
  resolveFfmpegPath,
} from './transcoder'

describe('transcoder', () => {
  it('builds AAC 192k args with faststart', () => {
    expect(buildTranscodeArgs('in.aiff', 'out.m4a')).toEqual([
      '-y',
      '-i',
      'in.aiff',
      '-vn',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      'out.m4a',
    ])
  })

  it('points to the unpacked binary inside a packaged app', () => {
    expect(
      resolveFfmpegPath(
        '/App/Resources/app.asar/node_modules/ffmpeg-static/ffmpeg',
      ),
    ).toBe('/App/Resources/app.asar.unpacked/node_modules/ffmpeg-static/ffmpeg')
    expect(() => resolveFfmpegPath(null)).toThrow()
  })

  it('rejects with the last stderr line when ffmpeg fails', async () => {
    const child = Object.assign(new EventEmitter(), {
      stderr: new EventEmitter(),
    })
    const transcode = createTranscoder({
      ffmpegPath: 'ffmpeg',
      spawn: () => child as never,
    })

    const result = transcode('in', 'out')
    child.stderr.emit('data', Buffer.from('header\nInvalid data found\n'))
    child.emit('close', 1)

    await expect(result).rejects.toThrow(/código 1: Invalid data found/)
  })
})
