# Pastel

Monorepo do Pastel.

| Pasta | O que é |
| --- | --- |
| [`apps/desktop`](apps/desktop) | Pastelplay, o player de música local (Electron) |
| [`apps/radio`](apps/radio) | Pastel Radio, rádio pessoal pelo navegador (Express) |
| [`spikes/pwa-audio`](spikes/pwa-audio) | Teste do app web de áudio no iPhone |

## Começando

```bash
pnpm install     # instala o workspace inteiro
pnpm dev         # abre o app desktop em modo desenvolvimento
pnpm test        # testes de todos os pacotes
```

O `apps/radio` usa npm e fica fora do workspace: `cd apps/radio && npm install && npm start`.
