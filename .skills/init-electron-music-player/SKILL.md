---
name: init-electron-music-player
description: Use esta skill sempre que o usuário pedir para iniciar, criar, bootstrap, escaffoldar ou configurar do zero o projeto do player de músicas local em Electron + TypeScript. Dispara em frases como "iniciar o projeto", "criar a estrutura", "bootstrap", "scaffold", "setup inicial", "começar o projeto do player", ou quando ainda não existe `package.json`/código no repositório e o trabalho precisa começar. Entrega um esqueleto funcional (Electron + Vite + React + TypeScript strict, Biome, pnpm) já alinhado com as decisões registradas em AGENTS.md (essentia.js, better-sqlite3 + Drizzle, `type` em vez de `interface`).
---

# Init: Electron Music Player

## Quando usar

- Diretório vazio, ou sem `package.json`, e o usuário quer começar o projeto.
- Usuário pede explicitamente pra "iniciar"/"escaffoldar"/"bootstrapar" o projeto.

Se já existir um projeto funcional, **não** rodar esta skill de novo — ela é só para o setup inicial.

## O que esta skill entrega

- Projeto Electron + Vite + React + TypeScript rodando (`pnpm dev` abre uma janela)
- Estrutura de pastas `src/main`, `src/renderer`, `src/shared`
- IPC mínimo de exemplo via `contextBridge` (canal `ping` → `pong`), pra validar que main/renderer conversam
- Biome configurado (lint + format), incluindo a regra que força `type` em vez de `interface`
- TypeScript em modo `strict`
- Dependências de domínio instaladas (mas não implementadas ainda): `essentia.js`, `better-sqlite3`, `drizzle-orm`, `drizzle-kit`
- `AGENTS.md` copiado para a raiz do projeto, se ainda não existir
- Primeiro commit no git

## Pré-requisitos

```bash
node -v   # precisa ser >= 18
pnpm -v   # se não tiver: corepack enable
```

## Passo a passo

### 1. Scaffold base com electron-vite

```bash
pnpm create electron-vite@latest . --template react-ts
pnpm install
```

> Usar `.` se o diretório atual já é a pasta do projeto; senão, passar o nome do projeto no lugar de `.`.

### 2. Ajustar estrutura de pastas

O template do `electron-vite` já cria algo como `src/main`, `src/preload`, `src/renderer`. Confirmar (ou criar) também:

```bash
mkdir -p src/shared
```

`src/shared` guarda tipos e utilitários usados tanto pelo `main` quanto pelo `renderer` (ex: o formato de uma `Track`, de um `HotCue`, etc).

### 3. TypeScript strict

Em `tsconfig.json` (e nos tsconfig específicos de cada pasta, se houver), garantir:

```json
{
  "compilerOptions": {
    "strict": true
  }
}
```

### 4. Biome (lint + format)

```bash
pnpm add -D -E @biomejs/biome
pnpm biome init
```

No `biome.json` gerado, adicionar a regra que força `type` em vez de `interface` (regra `useConsistentTypeDefinitions`, grupo `style`):

```json
{
  "linter": {
    "rules": {
      "style": {
        "useConsistentTypeDefinitions": {
          "options": { "style": "type" }
        }
      }
    }
  }
}
```

> A sintaxe exata de como passar `options` pode variar um pouco entre versões do Biome (algumas exigem também um campo de nível tipo `"level": "error"` junto do `options`). Checar a versão instalada com `pnpm biome --version` e confirmar na doc da regra (`useConsistentTypeDefinitions`) se o formato bateu.

### 5. Dependências de domínio

```bash
pnpm add essentia.js better-sqlite3 drizzle-orm
pnpm add -D drizzle-kit @types/better-sqlite3
```

⚠️ **Gotcha conhecido**: `better-sqlite3` é um módulo nativo (compilado). Ele precisa ser recompilado contra o ABI do Electron, não do Node do sistema — senão dá erro tipo `NODE_MODULE_VERSION mismatch` ao rodar `pnpm dev`. Resolver com:

```bash
pnpm add -D @electron/rebuild
pnpm exec electron-rebuild
```

Adicionar isso como um script `postinstall` no `package.json` pra não esquecer depois de cada `pnpm install`.

### 6. IPC de exemplo (validar contextBridge)

Criar um canal simples `ping` → `pong` entre main e renderer, usando `contextBridge.exposeInMainWorld` no preload e `ipcMain.handle` / `ipcRenderer.invoke`. Isso serve só pra confirmar que o isolamento de contexto está funcionando antes de implementar qualquer feature real.

Confirmar no `BrowserWindow` que:
- `contextIsolation: true`
- `nodeIntegration: false`

(o template do `electron-vite` já vem assim por padrão — só validar que ninguém mudou isso.)

### 7. Trazer o AGENTS.md

Se o `AGENTS.md` do projeto ainda não estiver na raiz, copiar/criar ele agora, antes de qualquer outra implementação — é ele que vai guiar convenções pro resto do trabalho.

### 8. Primeiro commit

```bash
git init
git add -A
git commit -m "chore: scaffold inicial do projeto (electron-vite + react + ts + biome)"
```

## Critérios de sucesso

- [ ] `pnpm dev` abre a janela do Electron sem erro
- [ ] `pnpm typecheck` sem erros
- [ ] `pnpm lint` sem erros
- [ ] Canal IPC de teste (`ping`/`pong`) responde corretamente
- [ ] `AGENTS.md` presente na raiz

## Notas

- Não implementar nenhuma feature de produto (BPM detection, hot cues, export Rekordbox) nesta skill — o objetivo é só ter o esqueleto rodando e configurado. Features reais ficam pra próximas skills.
- Se o usuário já tiver decidido algo diferente do que está aqui (ex: trocar `essentia.js` por outra lib), seguir a decisão mais recente do `AGENTS.md`, que é a fonte de verdade.