---
name: verify-phase
description: >-
  Checklist de comandos de verificação por fase do projeto expenseapp (typecheck, build, Prisma, testes e boot). Use ao concluir qualquer fase ou alteração relevante antes de responder ao usuário.
---

# Verificação de Entrega por Fase

Execute os comandos correspondentes à fase atual antes de concluir o trabalho:

## Sempre que alterar `@expenseapp/shared`
```bash
pnpm --filter @expenseapp/shared build && pnpm --filter @expenseapp/shared typecheck
```

## Fase 1 — Fundação & Banco
```bash
docker compose up -d --wait
pnpm --filter @expenseapp/shared typecheck
pnpm --filter @expenseapp/api typecheck && pnpm --filter @expenseapp/api build
pnpm --filter @expenseapp/api exec prisma migrate dev
pnpm --filter @expenseapp/api exec prisma db seed
```

## Fases 2 e 3 — API NestJS
```bash
pnpm --filter @expenseapp/api typecheck && pnpm --filter @expenseapp/api build
```

## Fase 4 — Testes da API & CI
```bash
pnpm --filter @expenseapp/api test
```

## Fase 5 — Web (`apps/web`)
```bash
pnpm --filter @expenseapp/web typecheck && pnpm --filter @expenseapp/web build
```

## Fase 6 — Mobile (`apps/mobile`)
```bash
pnpm --filter @expenseapp/mobile typecheck && pnpm --filter @expenseapp/mobile test
```

## Fase 7 — Deploy, EAS & documentação
```bash
pnpm typecheck && pnpm build
```
Checklist manual: API e Web em HTTPS; `eas.json` (`preview` + `production`); ADRs em `docs/adr/`; README com diagrama; fluxo completo testado em produção (ver `expense-app.md` Fase 7).
