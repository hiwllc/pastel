// Roda no Cloudflare Pages só nas rotas do _routes.json. Pareamento no iPhone:
// o app da Tela de Início não enxerga o que fica no Safari, então o código do
// QR vai no start_url do manifest, e o app instalado já abre com ele.
//
// Feito no servidor porque o Safari lê o manifest do HTML que chega. Tirar o
// manifest com um script, pra o iOS guardar o endereço da página, não funcionou
// no iOS 27.2 (o ícone abria sem o código)

// Macintosh: o iPad se apresenta como Mac
const IOS = /iPhone|iPad|iPod|Macintosh/

const pairQuery = (url) => {
  const api = url.searchParams.get('api')
  const code = url.searchParams.get('code')
  return api && code && /^[A-Za-z0-9 ]{6,12}$/.test(code)
    ? new URLSearchParams({ api, code }).toString()
    : null
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const query = pairQuery(url)

    if (url.pathname === '/pair.webmanifest') {
      const response = await env.ASSETS.fetch(
        new URL('/manifest.webmanifest', url),
      )
      const manifest = await response.json()
      return new Response(
        JSON.stringify({
          ...manifest,
          start_url: query ? `/pair?${query}` : manifest.start_url,
        }),
        {
          headers: {
            'content-type': 'application/manifest+json',
            'cache-control': 'no-store',
          },
        },
      )
    }

    const response = await env.ASSETS.fetch(request)
    if (!query || !IOS.test(request.headers.get('user-agent') ?? '')) {
      return response
    }
    const page = new HTMLRewriter()
      .on('link[rel="manifest"]', {
        element: (link) => {
          link.setAttribute('href', `/pair.webmanifest?${query}`)
        },
      })
      .transform(response)
    // Um 304 ou uma cópia guardada traria o manifest de outro código
    const headers = new Headers(page.headers)
    headers.set('cache-control', 'no-store')
    headers.delete('etag')
    return new Response(page.body, { status: page.status, headers })
  },
}
