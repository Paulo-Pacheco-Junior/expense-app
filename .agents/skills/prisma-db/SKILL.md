---
name: prisma-db
description: >-
  Fluxo seguro para alterar schema Prisma, criar migrations, rodar seed idempotente e gerenciar os containers PostgreSQL locais (dev :5432 e test :5433). Use ao modificar apps/api/prisma/schema.prisma, seed.ts ou debugar banco.
---

# Prisma & PostgreSQL Local — `@expenseapp/api`

## Pré-requisitos Locais
- `docker-compose.yml` usa `postgres:18`:
  - Dev: `localhost:5432` (`expenseapp_dev`)
  - Test: `localhost:5433` (`expenseapp_test`)
- Subir bancos com healthcheck:
  ```bash
  docker compose up -d --wait
  ```

## Fluxo de Schema & Migration
1. Edite `apps/api/prisma/schema.prisma`.
2. Gere e aplique migration em dev:
   ```bash
   pnpm --filter @expenseapp/api exec prisma migrate dev --name <nome_da_migration>
   ```
3. Sempre mantenha `apps/api/prisma/seed.ts` **idempotente** (`upsert` / UUIDs determinísticos):
   ```bash
   pnpm --filter @expenseapp/api exec prisma db seed
   ```
4. Para aplicar migrations no banco de testes (`5433`) antes de rodar testes de integração:
   ```bash
   DATABASE_URL="postgresql://postgres:postgres@localhost:5433/expenseapp_test" pnpm --filter @expenseapp/api exec prisma migrate deploy
   ```

## Verificação
- Confirme que `prisma migrate status` está sincronizado e `pnpm --filter @expenseapp/api typecheck` passa após gerar o client.
