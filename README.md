# expenseapp

Plataforma SaaS multi-tenant (API NestJS + painel Web + app mobile Expo) para gestão de despesas e reembolsos corporativos.

## Comece aqui: rodar localmente

Requisitos: Node.js `>=22.22.3`, pnpm `12.25.1` e Docker ativo.

### Primeira execução após clonar

Na raiz do projeto:

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
docker compose up -d --wait
pnpm --filter @expenseapp/shared build
pnpm --filter @expenseapp/api exec prisma migrate dev
pnpm --filter @expenseapp/api exec prisma db seed
```

### Iniciar no dia a dia

Garanta que o Docker está ativo:

```bash
docker compose up -d --wait
```

Em dois terminais, na raiz do projeto:

```bash
# Terminal 1 — API
pnpm --filter @expenseapp/api dev
```

```bash
# Terminal 2 — painel Web
pnpm --filter @expenseapp/web dev
```

Acesse `http://localhost:3000`. A API roda em `http://localhost:3333` e o painel se comunica com ela pelo BFF do Next.

Não é necessário repetir `pnpm install`, migrations ou seed a cada inicialização. Rode migrations quando houver novas migrations no projeto; rode o seed na configuração inicial ou quando quiser atualizar os dados demo.

Login demo de gestor, senha `123456`: `gestor@jrsistemas.com.br` ou `gestor@pjdev.com.br`.

Os botões de acesso demo são opcionais: para exibi-los, crie `apps/web/.env.local` a partir de `apps/web/.env.example` e habilite `NEXT_PUBLIC_DEMO=true`. O login manual funciona sem essa configuração.

> A API exige um `JWT_SECRET` com no mínimo 32 caracteres; o valor do `.env.example` atende ao requisito para desenvolvimento local.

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

Para verificação por fase, use [`.agents/skills/verify-phase/SKILL.md`](.agents/skills/verify-phase/SKILL.md).

## Hardening e débitos conhecidos

Itens conscientes para produção; nenhum bloqueia a demonstração.

| Item | Status | Observação |
| --- | --- | --- |
| Rate limit no login | Pendente | Sem `@nestjs/throttler`. Adicionar ~5 req/min por IP em `POST /auth/login` e mapear `429` no `AllExceptionsFilter` (hoje cairia em `HTTP_ERROR`). |
| Refresh/revogação de sessão | Pendente | Access token de 1h; o logout limpa o cookie, mas não revoga o JWT. |
| Upload de comprovantes | Pendente | Aceita o MIME declarado pelo cliente (validar magic bytes). O serving autenticado já existe: `/uploads` não é mais estático e o recibo sai por `GET /api/v1/expenses/:id/receipt` (mesma regra do detalhe, 404 fora do escopo, `no-store` + `nosniff`). |
| Observabilidade | Pendente | Sem request-id, métricas ou logging estruturado. |