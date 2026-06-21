---
name: next-feature
description: Use esta skill sempre que o usuário disser algo como "próxima feature", "next feature", "bora pra próxima", "implementa a próxima do roadmap", "continua o desenvolvimento", ou pedir para seguir trabalhando sem especificar exatamente o que fazer. Lê o ROADMAP.md do projeto, identifica o primeiro item pendente, implementa essa feature seguindo as convenções do AGENTS.md, e atualiza o status no ROADMAP.md e a entrada correspondente no CHANGELOG.md ao final.
---

# Next Feature

Skill que transforma "vai pra próxima feature" em uma ação concreta, usando o `ROADMAP.md` como fonte de verdade do progresso do projeto.

## Quando usar

- Usuário pede pra seguir pro próximo item do roadmap, sem detalhar o que é.
- Início de uma sessão de trabalho onde o usuário só quer continuar de onde parou.

Se o usuário pedir uma feature específica que **não** é a próxima pendente do roadmap, perguntar se é pra pular a ordem ou se é algo novo pra adicionar ao roadmap — não assumir.

## Passo a passo

1. Ler `ROADMAP.md` na raiz do projeto.
2. Identificar o primeiro item com status `🔲 pendente`, de cima para baixo.
3. Ler `AGENTS.md` para confirmar convenções de código vigentes antes de escrever qualquer linha.
4. Marcar o item como `🔄 em andamento` no `ROADMAP.md`.
5. Implementar a feature, atendendo aos critérios de aceite listados naquele item.
6. Rodar o checklist do `AGENTS.md` (typecheck, lint, test) e validar manualmente o fluxo (`pnpm dev`).
7. Marcar todos os critérios de aceite do item como concluídos e o status do item como `✅ feito` no `ROADMAP.md`.
8. Adicionar uma entrada curta em `CHANGELOG.md`, na seção `[Unreleased]` (em `Added`, `Changed` ou `Fixed`, conforme o caso) descrevendo a feature.
9. Commitar com mensagem referenciando a feature (ex: `feat: importação e indexação de biblioteca local`), incluindo as mudanças no `ROADMAP.md` e no `CHANGELOG.md` no mesmo commit.

## Regras

- **Uma feature por vez**, a menos que o usuário peça explicitamente mais de uma.
- **Não pular itens** do roadmap sem o usuário pedir — se o item do topo depender de algo não resolvido (ex: tabela do banco que outra feature ainda não criou), avisar o usuário em vez de simplesmente ir pra próxima.
- Se os critérios de aceite do item estiverem vagos ou ambíguos pra alguma decisão de implementação, perguntar antes de implementar, em vez de assumir.
- Sempre seguir o `AGENTS.md` para convenções (ex: nunca usar `interface`, sempre `type`; operações de disco só no processo `main`; etc).
- Se durante a implementação surgir a necessidade de uma sub-feature que não está no roadmap, perguntar ao usuário se quer adicionar como um item novo ou tratar como parte do item atual.

## Quando não há item pendente

Se todos os itens do `ROADMAP.md` estiverem `✅ feito`, avisar o usuário e perguntar se ele quer adicionar novas features ao roadmap em vez de implementar algo às pressas.
