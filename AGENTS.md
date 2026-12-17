# AGENTS.md — expenseapp

Guia rápido para agentes de IA trabalharem com precisão e economia de tokens. Regras arquiteturais inegociáveis ficam em `.agents/rules/architecture.md`; o blueprint completo e fases ficam em `expense-app.md`.

## Ferramentas (IA-first)

**Dia a dia:** Grok Build (Agent Haiku low / Composer 2.5) e VS Code (Fusion Agent). **Picos:** OpenCode (`gpt-oss:20b`) em fase inteira ou terminal pesado.

| Ferramenta | Uso típico | Leitura |
| --- | --- | --- |
| **Grok Build** | Agent econômico o dia inteiro | `.cursor/rules/ai-toolchain.mdc` |
| **VS Code Copilot** | Fusion Agent + completion | `.github/copilot-instructions.md` |
| **OpenCode** (Ghostty) | Escalada: fases, multi-pacote | `opencode.jsonc.example` (local: `opencode.jsonc`) |
| **Antigravity** | Plano, skills | `.agents/rules/ai-toolchain.md` |

Mapa completo: [`docs/AI-FIRST.md`](docs/AI-FIRST.md).

## Mapa do Monorepo (`pnpm` workspaces)

- `packages/shared` (`@expenseapp/shared`): Enums, schemas Zod e DTOs compartilhados. **Alterou contrato? Rode `build` antes de checar outros pacotes.**
- `apps/api` (`@expenseapp/api`): Backend **NestJS + TypeScript + Prisma + PostgreSQL**.
  - Bootstrap/Testabilidade: `src/app.ts` (`createApp()` sem `.listen()`), `src/main.ts`, `src/app.module.ts`.
  - Base transversal: `src/prisma/` (`PrismaService` global), `src/common/errors/app.error.ts` (`AppError`), `src/common/filters/all-exceptions.filter.ts`, `src/config/env.ts`.
  - Banco: `prisma/schema.prisma`, `prisma/seed.ts` (idempotente).
- `apps/web` (`@expenseapp/web`): Painel Gestor (Next.js App Router, Fase 5). Todo acesso autenticado do browser passa pelo Next; não exponha `API_URL` com `NEXT_PUBLIC_`.
- `apps/mobile` (`@expenseapp/mobile`): App Colaborador (Expo MVVM, Fase 6).

## Comandos Frequentes

- Infra local: `docker compose up -d --wait` (Postgres dev `:5432`, test `:5433`, imagem `postgres:18`)
- Shared: `pnpm --filter @expenseapp/shared build && pnpm --filter @expenseapp/shared typecheck`
- API: `pnpm --filter @expenseapp/api typecheck && pnpm --filter @expenseapp/api build`
- Prisma: `pnpm --filter @expenseapp/api exec prisma migrate dev` | `pnpm --filter @expenseapp/api exec prisma db seed`
- Monorepo global: `pnpm typecheck` | `pnpm lint` | `pnpm format:check` | `pnpm build`
- Antes do commit, o hook Husky roda **Prettier + ESLint** só nos arquivos staged (`lint-staged`); após `pnpm install`, confira `.husky/pre-commit`.

## Convenções para Economia de Contexto

1. Consulte `.agents/skills/` antes de implementar módulos NestJS, mexer no Prisma ou validar entregas.
2. Leia apenas as seções relevantes de `expense-app.md` (ex.: Seção 6 para contratos REST, Seção 7 para Web, Seção 8 para Mobile, **Seção 9.1** para mapa `[API-02]` ↔ fase, **§9.2** para escopo da fase).
3. Nunca implemente fases futuras fora do card/fase solicitado. Em commits de entrega, prefira o código do card no assunto (`[API-02]`, …) — ver **§9.1** em `expense-app.md`.
4. Gere um Implementation Plan antes de codar cada nova fase e valide com os comandos de verificação ao final.
