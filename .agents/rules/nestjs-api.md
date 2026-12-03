---
trigger: glob
description: Convenções NestJS da API expenseapp (multi-tenancy, RBAC, AppError)
globs: "apps/api/**/*.ts"
---

# NestJS — `apps/api`

Antes de editar controllers/services/guards, carregue a skill `nestjs-feature` (`.agents/skills/nestjs-feature/SKILL.md`).

Resumo: JWT → `@CurrentUser()`; filtro `organizationId` em toda query; `404` cross-tenant; transações Prisma + `AuditLog`; contratos só em `@expenseapp/shared`.