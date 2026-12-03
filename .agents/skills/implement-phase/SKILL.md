---
name: implement-phase
description: >-
  Roteiro para executar uma fase do expense-app.md com plano, escopo fechado e
  verificação. Use no Antigravity (slash /implement-phase), OpenCode ou Grok Build
  ao iniciar uma fase; implemente no Agent econômico (Haiku/Composer/Fusion) ou escale para OpenCode (gpt-oss:20b) se for fase inteira.
---

# Implementar uma fase

## Entrada

O usuário informa a fase (ex.: **Fase 2 — API Auth**) ou um código de card (ex.: **`[API-02]`**). Consulte o mapa em `expense-app.md` **§9.1**; leia o escopo em **§9.2** e contratos em `expense-app.md` §6 (se API).

## Passos

1. **Escopo:** Liste arquivos/pastas que serão criados ou alterados; recuse escopo de fases futuras.
2. **Implementation Plan:** Bullets ordenados (máx. ~15 linhas) — sem codar ainda.
3. **Execução:** Preferir **Agent econômico** (Grok Build Haiku/Composer ou Copilot Fusion) com escopo fechado. Fase §9 multi-pacote ou loop pesado de terminal → **OpenCode** (`build`/`phase`, `gpt-oss:20b`).
4. **Skills:** Durante a implementação, use `nestjs-feature`, `prisma-db` ou `verify-phase` conforme o card.
5. **Verificação:** Rode os comandos da fase (skill `verify-phase`) e só então declare a fase concluída.

## Saída

- Plano aprovado (se Antigravity/Grok Build)
- Ou diff + log dos comandos de verificação (qualquer IDE + terminal)