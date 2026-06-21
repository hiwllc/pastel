# Skills — Índice de setup

Este arquivo define a ordem de execução das skills de setup do projeto.
Execute uma por vez e aguarde o checklist ser concluído antes de avançar.

---

## Como usar

Cole este prompt no chat para iniciar:

```
Leia o arquivo .skills/00-index.md e execute as skills na ordem listada,
uma por vez. Após cada skill mostre o checklist de resultado e aguarde
minha confirmação antes de avançar para a próxima.
```

---

## Ordem de execução

| # | Arquivo | O que faz |
|---|---|---|
| 1 | `init-electron-music-player/SKILL.md` | Cria o projeto electron |
---

## Regras durante o setup

- Não pule etapas — cada skill depende da anterior
- Se algo falhar, cole o erro e peça: "corrija mantendo o contexto do skill X"
- Não execute migrations automaticamente — siga as instruções do agents.md
- Ao final de todas as skills, o projeto deve rodar com `npm run dev` sem erros
