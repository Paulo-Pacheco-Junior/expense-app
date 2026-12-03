# expenseapp — instruções Copilot (VS Code)

Este repositório usa desenvolvimento **IA-first** com configuração compartilhada em `AGENTS.md` e `.agents/`.

## Tier econômico (padrão)

- **Fusion Agent** e **inline completion** o dia inteiro — features, bugs e ajustes com escopo fechado.
- Siga `AGENTS.md`, `.agents/rules/architecture.md` e skills em `.agents/skills/` quando relevante.
- Valores monetários em **centavos** (`amountCents`). JWT: `organizationId` nunca no body; cross-tenant → `404`.

## Quando escalonar

- **Fase inteira** (`expense-app.md` §9), vários pacotes ou loop pesado de terminal → preferir **OpenCode** (`opencode`, `gpt-oss:20b`) ou fechar escopo no Fusion Agent.
- Revisão sem editar: agente **Plan & Review** (`.github/agents/plan-review.agent.md`).

## Comandos frequentes

```bash
docker compose up -d --wait
pnpm --filter @expenseapp/shared build && pnpm typecheck
pnpm --filter @expenseapp/api exec prisma migrate dev
```

Detalhes: `docs/AI-FIRST.md`.