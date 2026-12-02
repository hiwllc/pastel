import { describe, expect, it } from 'vitest'
import { cardFileName, clampClipStart, wrapText } from './share-card'

// Cada caractere vale 1
const measure = (value: string) => value.length

describe('card de compartilhamento', () => {
  it('quebra por palavra e corta com reticências na última linha', () => {
    expect(wrapText('Sun & Moon', 20, 2, measure)).toEqual(['Sun & Moon'])
    expect(wrapText('um dois tres', 8, 2, measure)).toEqual(['um dois', 'tres'])
    expect(wrapText('um dois tres quatro', 8, 2, measure)).toEqual([
      'um dois',
      'tres qu…',
    ])
  })

  it('corta palavra maior que a linha', () => {
    expect(wrapText('abcdefghij', 5, 1, measure)).toEqual(['abcd…'])
    expect(wrapText('abcdefghij kl', 5, 2, measure)).toEqual(['abcd…', 'kl'])
  })

  it('trecho do vídeo não passa do fim da faixa', () => {
    expect(clampClipStart(62.7, 200)).toBe(62)
    expect(clampClipStart(195, 200)).toBe(185)
    expect(clampClipStart(3, 10)).toBe(0)
  })

  it('nome do arquivo sem acento nem símbolo', () => {
    expect(cardFileName({ artist: 'Céu & Mar', title: 'Não / Sei' })).toBe(
      'ceu-mar-nao-sei.png',
    )
    expect(cardFileName({ artist: '東京', title: '夜' })).toBe('pastel.png')
  })
})
