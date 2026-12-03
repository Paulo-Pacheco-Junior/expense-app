# expenseapp

Plataforma SaaS multi-tenant para gestão de despesas e reembolsos corporativos: API, painel do gestor e app do colaborador.

Blueprint completo: [`expense-app.md`](expense-app.md). Toolchain IA: [`docs/AI-FIRST.md`](docs/AI-FIRST.md).

## Estado atual

Fase 1 concluída — monorepo, `@expenseapp/shared`, API NestJS + Prisma + PostgreSQL.

| Pacote | Papel |
| --- | --- |
| `packages/shared` | Enums, schemas Zod e DTOs |
| `apps/api` | NestJS + Prisma + PostgreSQL 18 |
| `apps/web` | Painel gestor (Next.js, Fase 5) |
| `apps/mobile` | App colaborador (Expo MVVM, Fase 6) |

## Pré-requisitos

- Node.js `22.23.5` (`.nvmrc`)
- pnpm `12.25.1`
- Docker

## Setup local

```bash
docker compose up -d --wait
cp apps/api/.env.example apps/api/.env
pnpm install
pnpm --filter @expenseapp/shared build
pnpm --filter @expenseapp/api exec prisma migrate deploy
pnpm --filter @expenseapp/api exec prisma db seed
pnpm --filter @expenseapp/api dev
```

API em `http://localhost:3333`. Postgres dev em `:5432`, testes em `:5433`.

## Contas de demonstração (seed)

Senha de todos: `123456`.

| Organização | Slug | Gestor | Colaborador |
| --- | --- | --- | --- |
| JrSistemas Sistemas Goiás Ltda | `jr-sistemas` | `gestor@jrsistemas.com.br` | `ana@jrsistemas.com.br` |
| PjDev Software Goiás S.A. | `pjdev` | `gestor@pjdev.com.br` | `carlos@pjdev.com.br` |

## Documentação

- [`expense-app.md`](expense-app.md) — arquitetura, contratos REST e fases
- [`AGENTS.md`](AGENTS.md) — mapa do monorepo para agentes
- [`docs/AI-FIRST.md`](docs/AI-FIRST.md) — Cursor, Copilot, OpenCode e Antigravity
