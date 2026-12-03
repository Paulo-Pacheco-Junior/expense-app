---
name: nestjs-feature
description: >-
  Guia para implementar módulos, controllers, guards, pipes e services na API NestJS (@expenseapp/api) respeitando multi-tenancy, RBAC, contratos @expenseapp/shared, AppError e auditoria ACID. Use ao criar ou editar endpoints da API (Fases 2, 3 e 4).
---

# NestJS Feature — `@expenseapp/api`

Use esta skill ao criar ou alterar módulos em `apps/api/src/modules/`.

## Padrões Obrigatórios

1. **Contratos Zod (`@expenseapp/shared`):**
   - Nunca redefina schemas de entrada/saída na API; importe de `@expenseapp/shared`.
   - Valide `body`/`query` com pipe Zod (lançando `AppError` `400` com `details` formatado se falhar).
2. **Multi-tenancy & RBAC:**
   - Extraia `organizationId`, `userId` e `role` exclusivamente do usuário autenticado no JWT (`@CurrentUser()` / `request.user`), **nunca** do `body` ou `query`.
   - Toda consulta Prisma (`findFirst`, `findMany`, `updateMany`) deve filtrar por `organizationId`.
   - Recurso inexistente ou pertencente a outra organização deve lançar `new AppError('Recurso não encontrado', HttpStatus.NOT_FOUND, 'NOT_FOUND')` (`404`, nunca `403`).
   - Use `@Roles('MANAGER')` + `RolesGuard` para endpoints restritos a gestores.
3. **Precisão Monetária:**
   - Sempre use inteiros em centavos (`amountCents`, `monthlyBudgetCents`). Nunca use `float` ou `number` decimal.
4. **Transações ACID & Auditoria:**
   - Criação e transições de status (`PENDING -> APPROVED`, `PENDING -> REJECTED`, `APPROVED -> PAID`) devem ocorrer dentro de `this.prisma.$transaction(async (tx) => { ... })` gravando `AuditLog` imutável na mesma transação.
   - Estados terminais (`REJECTED`, `PAID`) lançam `AppError` com `HttpStatus.CONFLICT` (`409`) e código `INVALID_STATUS_TRANSITION`.
5. **Efeitos Externos:**
   - Push notifications (Expo Push API) disparam **após** o commit da transação, dentro de `try/catch` com log.

## Verificação Pós-Edição
```bash
pnpm --filter @expenseapp/api typecheck && pnpm --filter @expenseapp/api build
```
