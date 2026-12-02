// Detecção do ambiente do iPhone. No iOS, o app adicionado à Tela de Início
// tem armazenamento SEPARADO do Safari: parear no Safari não vale pro app
// instalado (e gasta o código, que é de uso único)

type NavigatorLike = {
  userAgent: string
  platform?: string
  maxTouchPoints?: number
  standalone?: boolean
}

export function isIos(nav: NavigatorLike = navigator): boolean {
  return (
    /iPhone|iPad|iPod/.test(nav.userAgent) ||
    // iPad com iPadOS se apresenta como Mac
    (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1)
  )
}

// Aberto pelo ícone da Tela de Início (não numa aba do navegador)
export function isStandalone(
  nav: NavigatorLike = navigator as NavigatorLike,
  matchMedia: (query: string) => { matches: boolean } = window.matchMedia.bind(
    window,
  ),
): boolean {
  return (
    nav.standalone === true || matchMedia('(display-mode: standalone)').matches
  )
}

// "K7MP 2XQA" copiado do Safari → "K7MP2XQA"; null se não parece um código
export function parsePairingCode(text: string): string | null {
  const code = text.replace(/\s+/g, '').toUpperCase()
  return /^[A-Z0-9]{8}$/.test(code) ? code : null
}

// Abriu o QR numa aba do Safari: melhor instalar antes de parear
export function shouldInstallFirst(
  nav: NavigatorLike = navigator as NavigatorLike,
  matchMedia: (query: string) => { matches: boolean } = window.matchMedia.bind(
    window,
  ),
): boolean {
  return isIos(nav) && !isStandalone(nav, matchMedia)
}
