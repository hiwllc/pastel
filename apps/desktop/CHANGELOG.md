# Changelog

Todas as mudanças notáveis deste projeto são documentadas aqui.

Formato baseado em [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Como o projeto ainda não tem releases publicados, tudo fica em `[Unreleased]`, organizado por item do `ROADMAP.md`. Quando (e se) fizer sentido taggear uma versão, criar uma seção `## [x.y.z] - AAAA-MM-DD` e mover as entradas relevantes de `[Unreleased]` pra lá.

## [Unreleased]

### Added
- Scaffold inicial do projeto: Electron + Vite + React + TypeScript (strict) + Biome
- IPC de exemplo (`ping`/`pong`) via `contextBridge`, validando o isolamento de contexto
- Dependências de domínio instaladas: `essentia.js`, `better-sqlite3` (com rebuild automático via `electron-rebuild`), `drizzle-orm`
- Tailwind para estilização
- Roteamento do renderer configurado com `react-router-dom` e `electron-router-dom`
- Inteface da página inicial com barra lateral para navegação
- Páginas de Biblioteca e Favoritas adicionadas
- Player Adicionado
- Importação recursiva de biblioteca local com metadata, persistência SQLite e listagem na UI
- Player básico funcional (play/pause/seek/volume/skip), reproduzindo os arquivos reais da biblioteca via um protocolo customizado (`pastel-media://`) servido pelo processo main; a Biblioteca mostra qual faixa está tocando agora
- Transcodificação de AIFF pra WAV ao servir áudio (`aiff-transcoder.ts`), já que o `<audio>` do Chromium não decodifica AIFF nativamente
- Gênero da música capturado e persistido na importação (`common.genre` do `music-metadata`, colado numa coluna `genre`), preparando terreno pra filtros futuros
- Remover uma faixa da biblioteca direto pelo menu do `TrackCard` (novo componente genérico `<DropdownMenu>`, com confirmação em duas etapas antes de excluir)
- Playlists: criar, renomear, excluir, adicionar/remover faixas e reordenar (arrastar via "mover pra cima/baixo" no menu). Sidebar mostra as playlists de verdade em vez de dados mockados, com criação inline (sem modal). Faixas em playlist são limpas automaticamente via `ON DELETE CASCADE` quando a faixa é removida da biblioteca ou a playlist é excluída
- Campo de busca do Header agora funciona de verdade na Biblioteca (filtro por título/artista via `LIKE` no banco, com debounce de 300ms)
- Campo de busca do Header funciona em todas as páginas: Favoritas usa o mesmo filtro server-side com debounce da Biblioteca (combinado com `onlyLiked`); Playlist filtra as faixas já carregadas no cliente (título/artista); Home filtra as playlists por nome (placeholder próprio, "Buscar playlist")
- Favoritar faixas (Curtidas): ícone de coração no `TrackCard` marca/desmarca uma faixa como favorita (coluna `liked_at`, sobrevive a re-scan); página "Favoritas" lista as faixas curtidas de verdade, paginada, e remover uma faixa da biblioteca também some da lista de favoritas
- Tooltips estilizados (`<Tooltip>`, mesma paleta pastel do resto do app) em todo controle só-com-ícone: itens de menu/toggle/resetar da sidebar quando colapsada, controles do Player (anterior/tocar/próxima/favoritar/volume), e coração/menu de opções do `TrackCard`
- "Tocadas Recentemente" na Home mostra as faixas realmente tocadas, mais recente primeiro (coluna `last_played_at`, registrada sempre que uma faixa nova começa a tocar, nunca no toggle de pause/resume da mesma faixa)
- Nova página "Playlists" (`/playlists`), com ícone próprio na sidebar, listando todas as playlists em grid — antes só dava pra acessar clicando no nome de cada uma na sidebar expandida ou pela Home
- Ícone na bandeja do sistema (tray) com menu refletindo a faixa/estado atual (nome da faixa, "Tocar"/"Pausar" conforme o estado), com controles de tocar/pausar/próxima/faixa anterior direto por lá, "Abrir Pastelplay" e "Sair". Fechar a janela agora minimiza pro tray em vez de encerrar o app — só "Sair" no menu do tray (ou Cmd+Q) realmente fecha
- Ícone próprio do app (nota musical num quadrado arredondado, tom pastel-900) substituindo o átomo padrão do Electron — usado na janela/dock, no instalador (`build/icon.icns`/`.ico`) e num ícone dedicado pro tray (versão monocromática/template no macOS, versão colorida no Windows/Linux)
- README.md real (status, funcionalidades, instruções de download/dev), substituindo o placeholder de scaffold do electron-vite
- GitHub Actions: workflow de CI (`.github/workflows/ci.yml`, typecheck/lint/test a cada push/PR pra `main`) e workflow de Release (`.github/workflows/release.yml`, dispara em tag `v*`, builda em matrix macOS/Windows/Linux e publica os artefatos como *draft* numa GitHub Release via `electron-builder --publish always`)

### Changed
- Listagem da biblioteca agora é paginada (IPC `library:list` recebe `limit`/`offset`), com botão "Carregar mais" na página de Biblioteca em vez de carregar todas as faixas de uma vez
- Estado da biblioteca movido pra um contexto React compartilhado (`library-context.tsx`), eliminando o fetch duplicado entre `Layout` e `LibraryPage` e evitando recarregar a lista do zero ao navegar entre páginas
- Lista de faixas da Biblioteca agora é virtualizada (`@tanstack/react-virtual`), renderizando só as linhas visíveis em vez de todo o DOM da página de uma vez
- Importação agora processa os arquivos em lotes de ~20 (em vez de sequencial um a um) e reporta progresso ao vivo (pasta/arquivo sendo lido) via um novo canal de IPC push (`library:scan-progress`), com a lista da Biblioteca sendo atualizada aos poucos durante o scan em vez de só no final
- Layout responsivo: sidebar colapsável (clicar no título "Pastel"/ícone de nota musical alterna entre 240px expandida e 64px só com ícones, playlists ocultas nesse estado; colapsa automaticamente quando a janela fica abaixo de 1000px, mas continua expansível manualmente pelo mesmo botão mesmo nesse estado), Player não fica mais acoplado a uma largura fixa de sidebar (`left-[var(--sidebar-width)]`) e se reorganiza em janela estreita (esconde volume e depois capa/nome da faixa antes de esconder os labels de tempo, que nunca somem), padding das páginas/header agora escala por breakpoint em vez de `px-10` fixo, e a janela ganhou uma largura mínima (`minWidth: 600`)
- Favoritar (curtir) uma faixa agora está disponível em qualquer lugar que usa o `TrackCard` (Biblioteca, Favoritas, Playlist) e também direto no Player, todos sincronizados entre si
- Título da faixa no `TrackCard` agora trunca em uma linha (em vez de quebrar) e rola inteiro (efeito marquee) ao passar o mouse quando não cabe no espaço disponível; o mesmo efeito foi aplicado ao título da faixa atual no Player, que também ganhou largura fixa (`w-40`) pra garantir espaço pra barra de progresso central
- `Player` só aparece depois que alguma faixa é selecionada pra tocar — antes ficava sempre visível (com "Nenhuma música selecionada") assim que a biblioteca tinha faixas
- Página inicial (Home) mostra as playlists de verdade (nome, contagem real de faixas, link pra playlist) em vez de dados mockados, ordenadas por mais recente primeiro
- Cor de cada playlist agora é estável e consistente em qualquer lugar que ela aparece (cards da Home, da nova página Playlists, círculo ao lado do nome na sidebar) — antes alternava entre só duas cores conforme a posição na lista; agora é derivada do id da playlist (~8 tons pastel da paleta já existente, nunca muda)

### Fixed
- Servir MP3/WAV/FLAC via `net.fetch` pro `file://` não implementava Range de verdade (sempre 200, sem `content-length`), quebrando o cálculo de duração de algumas faixas; trocado por streaming manual com `fs.createReadStream`/`fs.stat` e parsing de `Range` próprio no protocolo `pastel-media://`
- Scroll duplo na Biblioteca/Favoritas/Playlist: a lista virtualizada tinha sua própria região de scroll aninhada dentro do scroll do `<main>`; agora a lista virtualiza contra o scroll único do `<main>` (`scrollMargin` do `@tanstack/react-virtual`, medido via `offsetTop`), e a posição de scroll reseta ao trocar de rota
- Clicar numa faixa que já está tocando (pra pausar) reiniciava a reprodução do zero em vez de pausar — `play()` agora detecta que a faixa clicada já é a atual e apenas alterna play/pause
- Tooltip do botão "Resetar aplicativo" aparecia longe do botão de verdade — o `<Tooltip>` mede a posição a partir do seu próprio wrapper, e por o botão usar `position: absolute`, o wrapper colapsava sem relação com a posição visual real; corrigido movendo o posicionamento pro `<Tooltip>`
- Páginas com altura fixa de viewport (`h-[calc(100dvh-80px)]`/`min-h-[calc(100dvh-80px)]`) escondiam parte do conteúdo atrás do Player quando ele estava visível, e geravam scroll desnecessário em estados vazios (a altura não descontava o espaço já ocupado por cabeçalho/título acima); Home e os estados vazios de Biblioteca/Favoritas/Playlist não dependem mais de altura de viewport fixa
- Ícone do tray aparecia gigante no menu bar do macOS — o ícone do app (512×512) estava sendo passado direto pro `Tray` sem redimensionar; trocado por assets dedicados já no tamanho certo (22×22/44×44). Um segundo bug relacionado: o script usado pra gerar esses assets rodou numa tela Retina e exportou tudo com o dobro do tamanho pedido (22 virou 44) sem que os outros ícones (que passaram por um resize explícito depois) fossem afetados — só os assets do tray, copiados direto da saída do script, ficaram errados; corrigido redimensionando os arquivos pro tamanho certo
- `electron-builder.yml`/`package.json` ainda tinham metadados do scaffold inicial (`productName: pastelplay-scaffold`, `appId: com.electron.app`, descrições de uso de câmera/pasta Documents/Downloads que o app nunca pediu, URL de auto-update fake) — atualizados pra refletir o app de verdade antes da primeira build empacotada
- Menu bar do macOS mostrava "Electron" em negrito em vez de "Pastelplay" — sem um menu de aplicativo customizado, o Electron usa o nome do bundle/processo em execução (sempre "Electron" no modo dev, já que roda o binário genérico); corrigido com `app.setName('Pastelplay')` + um menu customizado (`Menu.setApplicationMenu`) cujo primeiro item usa `app.name` como label
- App empacotado (build de verdade, não `pnpm dev`) crashava na abertura com `Error: Cannot find module 'react/jsx-runtime'` — `react`/`react-dom` estavam em `devDependencies`, e o `electron-builder` só inclui `dependencies` de produção no `app.asar`; como `electron-router-dom` (usado no processo main) faz um require incondicional de `react/jsx-runtime` dentro do seu bundle único, faltava o módulo em runtime. Corrigido movendo `react`/`react-dom` pra `dependencies`

---

> **Convenção:** sempre que um item do `ROADMAP.md` for marcado como `✅ feito`, adicionar a entrada correspondente aqui também — em `Added`, `Changed` ou `Fixed`, conforme o caso. Uma linha curta já basta; detalhes técnicos ficam no código/commit.
