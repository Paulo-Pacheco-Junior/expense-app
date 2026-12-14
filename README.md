# expenseapp

Plataforma SaaS multi-tenant (API NestJS + painel Web + app mobile Expo) para gestão de despesas e reembolsos corporativos.

| Documento | Uso |
| --- | --- |
| [`expense-app.md`](expense-app.md) | Blueprint técnico, contratos REST e roteiro por fases |
| [`AGENTS.md`](AGENTS.md) | Guia para agentes de IA e comandos frequentes do monorepo |

## Backlog e códigos de card

Os prefixos **`[INFRA-01]`**, **`[API-02]`**, **`[WEB-03]`**, etc. são **IDs de cards do Trello** (backlog), não rotas da API. Cada **fase §9** agrupa um ou mais cards para implementação em sessão; status e checklist detalhado ficam no board.

Mapa completo (18 cards), convenção de commits e tabela código ↔ fase: **[`expense-app.md` §9.1](expense-app.md#91-códigos-de-backlog-trello-e-commits)**. Escopo de implementação por fase: **[§9.2](expense-app.md#92-fases-de-execução-prompts-sugeridos)**.

| Fase §9 | Cards |
| ---: | --- |
| 1 | `[INFRA-01]` + `[API-01]` |
| 2 | `[API-02]` + `[API-03]` |
| 3 | `[API-04]` + `[API-05]` |
| 4 | `[QA-01]` |
| 5 | `[WEB-01]` … `[WEB-04]` |
| 6 | `[MOB-01]` … `[MOB-04]` |
| 7 | `[DEVOPS-01]` + `[DOCS-01]` + `[DOCS-02]` |

## Execução local (resumo)

Requisitos: Node ≥ 22, pnpm 12, Docker.

```bash
pnpm install
docker compose up -d --wait
pnpm --filter @expenseapp/shared build
pnpm --filter @expenseapp/api exec prisma migrate dev
pnpm --filter @expenseapp/api exec prisma db seed
pnpm --filter @expenseapp/web dev
```

O painel sobe em `http://localhost:3000` e fala com a API em `:3333` pelo BFF do Next. Contas demo de gestor, senha `123456`: `gestor@jrsistemas.com.br` e `gestor@pjdev.com.br`.

> **Botões de acesso demo:** aparecem apenas com `NEXT_PUBLIC_DEMO=true` em `apps/web/.env.local` (o valor é inlinado no build do Next). Sem o flag, o login manual com as credenciais acima continua funcionando.
>
> **JWT_SECRET:** a API exige no mínimo 32 caracteres (validado em `apps/api/src/config/env.ts`).

Para verificação por fase, use [`.agents/skills/verify-phase/SKILL.md`](.agents/skills/verify-phase/SKILL.md).

## Hardening e débitos conhecidos

Itens conscientes para produção; nenhum bloqueia a demonstração.

| Item | Status | Observação |
| --- | --- | --- |
| Rate limit no login | Pendente | Sem `@nestjs/throttler`. Adicionar ~5 req/min por IP em `POST /auth/login` e mapear `429` no `AllExceptionsFilter` (hoje cairia em `HTTP_ERROR`). |
| Refresh/revogação de sessão | Pendente | Access token de 1h; o logout limpa o cookie, mas não revoga o JWT. |
| Upload de comprovantes | Pendente | Aceita o MIME declarado pelo cliente e serve arquivos públicos em `/uploads`; endurecer com magic bytes e serving autenticado. |
| Observabilidade | Pendente | Sem request-id, métricas ou logging estruturado. |