---
trigger: glob
description: Alterações de schema Prisma, migrations e seed idempotente
globs: "apps/api/prisma/**"
---

# Prisma — `apps/api/prisma`

Carregue a skill `prisma-db` antes de mudar `schema.prisma`, migrations ou `seed.ts`.

Nunca quebre seed idempotente. Após alterar contrato em `packages/shared`, rode build do shared antes dos typechecks da API.