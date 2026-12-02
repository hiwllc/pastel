# CLAUDE.md — apps/api

API do Pastel na nuvem (fase 1 do plano "Pastel na nuvem — plano de arquitetura"). Cloudflare Workers + Hono + D1 + R2, pensada pra caber no plano gratuito com um usuário e virar multi-tenant sem migração. Setup e rotas: ver `README.md`.

## Comandos

```bash
pnpm dev                  # wrangler dev (precisa de .dev.vars; ver .dev.vars.example)
pnpm db:migrate:local     # aplica migrations/ no D1 local
pnpm test                 # vitest (Node, sem wrangler)
pnpm typecheck / lint
```

## Arquitetura

- `src/app.ts` monta o Hono: CORS em `/v1/*` (origens de `ALLOWED_ORIGINS`), rotas públicas (`publicDeviceRoutes`: bootstrap e resgate de código), rotas autenticadas (`requireDevice` + `deviceRoutes` + `trackRoutes` + `playlistRoutes`) e `/dev-storage/*` só com `STORAGE_MODE=local`. `createApp({ now })` recebe o relógio injetado: os testes avançam o tempo sem `vi.useFakeTimers`.
- `src/db.ts` é o **único** lugar com SQL (D1 puro, sem ORM: menos dependência no Worker e o teste roda o mesmo SQL no SQLite do Node). Toda query de dado de usuário filtra por `user_id`. Ordenações por `created_at` desempatam por `rowid`, porque dois registros criados no mesmo milissegundo ficavam em ordem indefinida (pegou num teste com relógio fixo).
- `src/storage.ts`: `Signer` com duas implementações. `createR2Signer` assina SigV4 com `aws4fetch` direto no endpoint S3 do R2 (`<account>.r2.cloudflarestorage.com/<bucket>/<key>`), com **`allHeaders: true`**: por padrão o `aws4fetch` deixa `content-type` fora da assinatura, e a URL de upload aceitaria qualquer tipo (pego pelo teste "gera URL de upload assinada"). `createLocalSigner` gera URLs HMAC pro próprio Worker (`/dev-storage/<key>?method&expires&signature`), servidas pelo binding `MEDIA` com suporte a Range. A assinatura inclui o método, então uma URL de PUT não serve pra GET.
- Chaves no R2: `users/<userId>/tracks/<trackId>.<ext>` e `users/<userId>/covers/<trackId>.<ext>`. O `uploads/complete` só aceita chave dentro desse prefixo (senão um usuário apontaria a própria faixa pro arquivo de outro) e confere o tamanho real no R2, porque a URL pré-assinada não limita tamanho.
- Autenticação: token aleatório de 32 bytes por dispositivo, guardado como SHA-256 (`devices.token_hash`). `last_seen_at` só é atualizado se passou 1 h, pra não gastar escrita do D1 a cada requisição. Bootstrap protegido pelo secret `BOOTSTRAP_TOKEN` (comparação em tempo constante); no modo de um usuário, ele cria o dono na primeira vez e reaproveita depois. Pareamento: código de 8 caracteres sem 0/O/1/I/L, guardado como hash, uso único (`DELETE ... RETURNING`), expira em 10 min.
- Faixas: `PUT /tracks/:id` faz upsert lendo antes, então campo opcional **ausente** mantém o valor salvo e `null` explícito limpa. `DELETE` é soft delete (`deleted_at`), apaga os objetos do R2, e a faixa continua aparecendo no `?updatedSince=` pra os outros dispositivos saberem. `serverTime` da listagem é pego antes da query, pra nada escapar entre dois syncs.
- Pareamento: `POST /v1/pairing-codes` devolve também `pairUrl` (`WEB_APP_URL/pair?api=<origem da API>&code=...`), que o desktop mostra como QR Code; `null` com `WEB_APP_URL` vazio (aí o desktop mostra só o código). `WEB_APP_URL` e `ALLOWED_ORIGINS` ficam juntos em `vars` no `wrangler.jsonc`: depois do deploy do `apps/web` os dois recebem o endereço do Cloudflare Pages.
- Curtidas e histórico: `POST /v1/activity` recebe um lote de até 100 (`TrackActivity`). Cada `UPDATE` só pega se for mais novo que o salvo (`COALESCE(liked_changed_at, liked_at, 0) < ?`, e o equivalente pra `last_played_at`), então reenviar ou chegar fora de ordem é inofensivo e não mexe no `updated_at`. Data no futuro (relógio adiantado) vale como agora. O `PUT /tracks/:id` segue a mesma regra (`resolveLiked`), senão reenviar uma faixa desfaria a curtida feita no celular; um desktop antigo, que não manda `likedChangedAt`, só altera a curtida enquanto a nuvem também não tiver essa data.
- Playlists: id é UUID gerado no cliente. `PUT /playlists/:id` **substitui a playlist inteira** (nome + `trackIds` na ordem, até `MAX_PLAYLIST_TRACKS`, sem repetidos) e recria se estava removida; o desktop manda o estado atual a cada mudança, então é idempotente. `trackIds` pode citar faixas que ainda não existem ou não têm áudio (o envio delas pode estar em andamento): quem toca filtra por `hasAudio`. A troca roda num `db.batch` (atômico no D1: ninguém lê a playlist pela metade), com os INSERTs de `playlist_tracks` em lotes de 20 linhas, porque o D1 aceita no máximo 100 parâmetros por query. A posição é o índice com zeros à esquerda (`000000`, `000001`...), não o índice fracionário que o comentário da migração previa: com a substituição inteira não há edição concorrente de uma faixa só. `DELETE` é soft delete da playlist (as faixas ficam; quem decide apagar faixa é o desktop, pelos motivos dele) e apaga as linhas de `playlist_tracks`. O `db.batch` também existe no D1 falso de `test/fakes.ts` (BEGIN/COMMIT/ROLLBACK no SQLite do Node).

## Testes

`test/fakes.ts`: D1 em memória sobre `node:sqlite` (Node 22.13+, sem flag), aplicando todas as `migrations/*.sql` de produção, em ordem, e um R2 falso em memória com Range. `test/api.test.ts` chama `app.request(...)` com esse `env`. Cobre auth/revogação, pareamento (uso único, expiração), validação, sync com removidas, assinatura das URLs, confirmação de upload, isolamento entre usuários e o modo local ponta a ponta.

Verificação manual feita em 2026-11-28 com `wrangler dev` (workerd + D1/R2 simulados): bootstrap → faixa → URL de upload → PUT de 3 MB → complete → download idêntico → Range 206 → pareamento de um segundo dispositivo.

## Fora do escopo da fase 1

Sync de playlists (as tabelas existem no schema, sem rotas ainda), cadastro multi-usuário, cotas e cobrança, rate limit no resgate de código de pareamento (o código tem ~40 bits e dura 10 min). Ver o plano e a seção "Como escalar".
