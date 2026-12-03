# expenseapp — Blueprint de Arquitetura e Implementação (Antigravity IDE)

> **Instrução para o Agente (Antigravity IDE):**
> Leia este documento integralmente antes de criar ou editar qualquer arquivo. Este é o contrato técnico oficial do projeto **expenseapp**.
> - **Execute em fases (cards):** Nunca tente gerar o monorepo inteiro em um único turno. Siga a ordem das fases da **Seção 9** ou o **código de card** (`[API-02]`, etc.) explicitamente solicitado. O mapa card ↔ fase está em **§9.1**.
> - **Gere sempre um Implementation Plan antes de codar** cada fase.
> - **Valide cada entrega** executando os comandos de verificação (`typecheck`, `lint`, `prisma migrate`, `test`) no terminal antes de concluir o card.
> - **Respeite o escopo enxuto:** Não adicione microservices, GraphQL, OCR com IA, sistemas de pagamento ou bibliotecas não solicitadas.

---

## 1. Visão Geral do Produto

**expenseapp** é uma plataforma SaaS Multi-tenant (API + Painel Web + App Mobile) para gestão de despesas e reembolsos corporativos de equipes externas.

* **Fluxo Principal:**
  1. O colaborador (App Mobile) fotografa o recibo e registra a despesa vinculada a um centro de custo (mesmo offline, via fila local com `Idempotency-Key`).
  2. O gestor (Painel Web) acompanha indicadores mensais, confere a foto do comprovante lado a lado com os dados e a trilha de auditoria, e aprova, rejeita (com motivo) ou marca como paga.
  3. O colaborador recebe uma **Push Notification** em tempo real a cada mudança de status e acompanha a linha do tempo de auditoria no app.
  4. O gestor exporta relatórios filtrados em CSV.

---

## 2. Regras Arquiteturais Inegociáveis

1. **Monorepo com `pnpm` workspaces:** `packages/shared`, `apps/api`, `apps/web`, `apps/mobile`.
2. **Contratos Compartilhados (`@expenseapp/shared`):** Todos os schemas **Zod**, enums e tipos de entrada/saída residem em `packages/shared` e são consumidos pela API, Web e Mobile.
3. **Precisão Monetária:** Valores monetários nunca usam `float` ou `decimal`. Armazene, calcule e trafegue sempre em centavos inteiros (`amountCents: number`). Ex.: R$ 85,50 = `8550`.
4. **Multi-tenancy Estrito:** Toda entidade de negócio carrega `organizationId`. O `organizationId` é extraído exclusivamente do JWT (`req.auth`) — **nunca** do `body` ou `query`. Tentativas de acessar recursos de outra organização devem retornar `404 Not Found` (não `403`, para não vazar existência).
5. **RBAC:** Dois perfis (`EMPLOYEE` e `MANAGER`). `EMPLOYEE` só visualiza e cria as próprias despesas; `MANAGER` visualiza, aprova, rejeita, marca como paga e gerencia centros de custo da sua organização.
6. **Máquina de Estados & Auditoria ACID:**
   - Transições válidas: `PENDING -> APPROVED`, `PENDING -> REJECTED`, `APPROVED -> PAID`.
   - Estados terminais (`REJECTED`, `PAID`) rejeitam qualquer transição com `409 Conflict`.
   - Toda criação ou mudança de status grava um registro imutável em `AuditLog` dentro da mesma transação Prisma (`prisma.$transaction`).
7. **Idempotência no POST:** `POST /api/v1/expenses` suporta o header `Idempotency-Key`. Chaves repetidas dentro da mesma organização retornam o status e o JSON salvos em `IdempotencyKey` sem duplicar a despesa.
8. **Push Notifications fora da transação:** Conclua o `commit` no PostgreSQL primeiro; dispare a Expo Push API em seguida dentro de um `try/catch` com log, garantindo que falhas externas nunca revertam operações financeiras.
9. **Mobile em MVVM Estrito:** Separação explícita por feature em `views/`, `viewModels/`, `repositories/` e `models/`. Views devem ser declarativas e não conter chamadas HTTP ou lógica de negócio direta; ViewModels encapsulam estado e regras via custom hooks testáveis.
10. **Formato Padrão de Erros da API:**
    ```json
    {
      "code": "INVALID_STATUS_TRANSITION",
      "message": "Mensagem clara em português",
      "details": null
    }
    ```

---

## 3. Estrutura de Pastas do Monorepo

```text
expenseapp/
├── .agents/
│   └── rules/
│       └── architecture.md        # Copiar a Seção 2 para persistência de regras
├── .github/
│   └── workflows/
│       └── ci.yml                 # Lint, typecheck e testes com Postgres
├── docs/
│   └── adr/
│       ├── 001-mvvm-react-native.md
│       ├── 002-multi-tenancy-acid-vs-firestore.md
│       └── 003-idempotency-offline-queue.md
├── packages/
│   └── shared/                    # @expenseapp/shared (Zod, enums, tipos)
│       ├── src/
│       │   ├── constants/
│       │   │   └── enums.ts
│       │   ├── schemas/
│       │   │   ├── auth.schema.ts
│       │   │   ├── cost-center.schema.ts
│       │   │   └── expense.schema.ts
│       │   └── index.ts
│       ├── package.json
│       └── tsconfig.json
├── apps/
│   ├── api/                       # NestJS + TS + Prisma + Vitest
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── seed.ts
│   │   ├── src/
│   │   │   ├── common/            # errors/app.error.ts, filters/, guards/, decorators/, pipes/, interceptors/
│   │   │   ├── config/            # env.ts (Zod), storage.ts, swagger.ts
│   │   │   ├── prisma/            # prisma.module.ts, prisma.service.ts
│   │   │   ├── health/            # health.controller.ts
│   │   │   ├── modules/
│   │   │   │   ├── auth/
│   │   │   │   ├── cost-centers/
│   │   │   │   ├── expenses/      # includes state-machine.ts (função pura)
│   │   │   │   ├── dashboard/
│   │   │   │   └── uploads/
│   │   │   ├── services/          # push-notification.service.ts
│   │   │   ├── app.module.ts      # Módulo raiz NestJS
│   │   │   ├── app.ts             # Exporta createApp() sem .listen()
│   │   │   └── main.ts            # Bootstrap NestJS
│   │   └── tests/
│   │       ├── unit/
│   │       └── integration/
│   ├── web/                       # Next.js App Router + Tailwind + shadcn/ui + React Query
│   └── mobile/                    # Expo + Expo Router + MVVM + React Query + NetInfo
├── docker-compose.yml
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── package.json
```

---

## 4. Infraestrutura Local (`docker-compose.yml`)

```yaml
services:
  postgres:
    image: postgres:18
    container_name: expenseapp_db
    ports:
      - "5432:5432"
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: expenseapp_dev
    volumes:
      - pg_data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d expenseapp_dev"]
      interval: 5s
      timeout: 5s
      retries: 10

  postgres_test:
    image: postgres:18
    container_name: expenseapp_db_test
    ports:
      - "5433:5432" # host :5433 → Postgres interno :5432
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: expenseapp_test
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d expenseapp_test"]
      interval: 5s
      timeout: 5s
      retries: 10

volumes:
  pg_data:
```

**Variáveis de Ambiente (`apps/api/.env.example`):**
```env
PORT=3333
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/expenseapp_dev"
JWT_SECRET="dev-super-secret-change-in-production"
STORAGE_PROVIDER="local" # "local" em dev | "r2" ou "s3" em produção
API_PUBLIC_URL="http://localhost:3333"
```
> *Nota de produtividade:* Suporte `STORAGE_PROVIDER="local"` salvando em `apps/api/uploads` (servido estaticamente em `/uploads`) para desenvolvimento local imediato sem bloqueio de credenciais externas, com interface `StorageProvider` pronta para plugar Cloudflare R2 / AWS S3 / Firebase Storage no deploy.

---

## 5. Modelagem do Banco de Dados (`apps/api/prisma/schema.prisma`)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum UserRole {
  EMPLOYEE
  MANAGER
}

enum ExpenseCategory {
  FOOD
  TRANSPORT
  LODGING
  SUPPLIES
  OTHER
}

enum ExpenseStatus {
  PENDING
  APPROVED
  REJECTED
  PAID
}

enum AuditAction {
  CREATED
  APPROVED
  REJECTED
  PAID
}

model Organization {
  id        String   @id @default(uuid())
  name      String
  slug      String   @unique
  createdAt DateTime @default(now())

  users           User[]
  costCenters     CostCenter[]
  expenses        Expense[]
  auditLogs       AuditLog[]
  idempotencyKeys IdempotencyKey[]
}

model User {
  id             String   @id @default(uuid())
  organizationId String
  name           String
  email          String   @unique
  passwordHash   String
  role           UserRole @default(EMPLOYEE)
  expoPushToken  String?
  active         Boolean  @default(true)
  createdAt      DateTime @default(now())

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  expenses     Expense[]    @relation("ExpenseAuthor")
  auditLogs    AuditLog[]   @relation("AuditActor")

  @@index([organizationId, role])
}

model CostCenter {
  id                 String   @id @default(uuid())
  organizationId     String
  name               String
  code               String
  monthlyBudgetCents Int?
  active             Boolean  @default(true)
  createdAt          DateTime @default(now())

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  expenses     Expense[]

  @@unique([organizationId, code])
  @@index([organizationId])
}

model Expense {
  id              String          @id @default(uuid())
  organizationId  String
  userId          String
  costCenterId    String
  title           String
  description     String?
  amountCents     Int
  category        ExpenseCategory
  status          ExpenseStatus   @default(PENDING)
  expenseDate     DateTime
  receiptUrl      String
  rejectionReason String?
  createdAt       DateTime        @default(now())
  updatedAt       DateTime        @updatedAt

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  user         User         @relation("ExpenseAuthor", fields: [userId], references: [id])
  costCenter   CostCenter   @relation(fields: [costCenterId], references: [id])
  auditLogs    AuditLog[]

  @@index([organizationId, status, createdAt(sort: Desc)])
  @@index([organizationId, userId, createdAt(sort: Desc)])
  @@index([organizationId, costCenterId])
}

model AuditLog {
  id             String         @id @default(uuid())
  organizationId String
  expenseId      String
  actorId        String
  action         AuditAction
  fromStatus     ExpenseStatus?
  toStatus       ExpenseStatus
  note           String?
  createdAt      DateTime       @default(now())

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  expense      Expense      @relation(fields: [expenseId], references: [id], onDelete: Cascade)
  actor        User         @relation("AuditActor", fields: [actorId], references: [id])

  @@index([organizationId, expenseId, createdAt])
}

model IdempotencyKey {
  id             String   @id @default(uuid())
  organizationId String
  key            String
  statusCode     Int
  responseBody   Json
  createdAt      DateTime @default(now())

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)

  @@unique([organizationId, key])
  @@index([createdAt])
}
```

### Especificação do `prisma/seed.ts` (Idempotente)
* **Empresa 1:** `JrSistemas Sistemas Goiás Ltda` (`slug: "jr-sistemas"`)
  * Gestor: `gestor@jrsistemas.com.br` / senha `123456` (`MANAGER`)
  * Colaborador: `ana@jrsistemas.com.br` / senha `123456` (`EMPLOYEE`)
  * Centros de custo: `CC-COM` (Novos Clientes, teto R$ 5.000,00), `CC-OPS` (Implantação e Suporte, teto R$ 8.000,00), `CC-ADM` (Administrativo, teto R$ 3.000,00)
  * ~12 despesas realistas distribuídas entre `PENDING`, `APPROVED`, `REJECTED` e `PAID`, todas com `AuditLog` coerente.
* **Empresa 2:** `PjDev Software Goiás S.A.` (`slug: "pjdev"`)
  * Gestor: `gestor@pjdev.com.br` / senha `123456` (`MANAGER`)
  * Colaborador: `carlos@pjdev.com.br` / senha `123456` (`EMPLOYEE`)
  * Centros de custo: `CC-LOG` (Implantação Regional, teto R$ 10.000,00), `CC-VND` (Novos Clientes, teto R$ 6.000,00)
  * ~8 despesas realistas com seus `AuditLog`.

---

## 6. Contrato da API (`/api/v1`)

| Método | Rota | Perfil | Regras |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/login` | Público | Retorna `{ accessToken, user: { id, name, email, role, organization: { id, name, slug } } }`. |
| `GET` | `/auth/me` | Auth | Retorna o perfil autenticado + organização. |
| `PATCH` | `/auth/push-token` | Auth | Atualiza `expoPushToken` do usuário autenticado. |
| `GET` | `/cost-centers` | Auth | Lista centros de custo ativos da `organizationId`. |
| `POST` | `/cost-centers` | `MANAGER` | Cria centro de custo (`name`, `code`, `monthlyBudgetCents?`). |
| `POST` | `/uploads/receipt` | Auth | `multipart/form-data` (campo `file`, máx. 5MB, `image/jpeg`, `image/png`, `image/webp`). Retorna `{ receiptUrl }`. |
| `POST` | `/expenses` | Auth | Suporta header `Idempotency-Key`. Valida se `costCenterId` pertence à `organizationId`. Cria despesa (`PENDING`) + `AuditLog(CREATED)` + registro `IdempotencyKey` na mesma transação. |
| `GET` | `/expenses` | Auth | Query params: `page`, `limit`, `status`, `costCenterId`, `search`. Se `EMPLOYEE`, força `userId = req.auth.userId`. Retorna `{ data, meta: { page, limit, total, totalPages } }`. |
| `GET` | `/expenses/:id` | Auth | Inclui `costCenter`, `user` e `auditLogs` (ordenados por `createdAt asc`). Retorna `404` se de outra empresa (ou de outro usuário quando `EMPLOYEE`). |
| `PATCH` | `/expenses/:id/approve` | `MANAGER` | `PENDING -> APPROVED` + `AuditLog(APPROVED)` + Push Notification assíncrono. |
| `PATCH` | `/expenses/:id/reject` | `MANAGER` | Exige `{ reason }` (mín. 5 chars). `PENDING -> REJECTED` + `AuditLog(REJECTED)` + Push Notification assíncrono. |
| `PATCH` | `/expenses/:id/pay` | `MANAGER` | `APPROVED -> PAID` + `AuditLog(PAID)` + Push Notification assíncrono. |
| `GET` | `/dashboard/summary` | `MANAGER` | Retorna totais do mês atual (`pendingCents`, `approvedCents`, `paidCents`, `pendingCount`) e array `byCostCenter` (gasto vs `monthlyBudgetCents`). |
| `GET` | `/expenses/export` | `MANAGER` | Aceita filtros de `GET /expenses` e retorna `text/csv` (UTF-8 com BOM) pronto para download. |

---

## 7. Especificação do Painel Web (`apps/web`)

* **Stack:** Next.js (App Router), TypeScript, Tailwind CSS, `shadcn/ui`, `@tanstack/react-query`, `react-hook-form` + `@hookform/resolvers/zod`, `lucide-react`, `sonner` (toasts).
* **Telas e Requisitos:**
  1. **`/login`:** Formulário tradicional + **2 botões de acesso rápido 1-clique** (*"Entrar como Gestor — JrSistemas"* e *"Entrar como Gestor — PjDev"*), exibindo a explicação de demonstração Multi-tenant.
  2. **`/` (Dashboard):** 4 KPIs do mês (Pendente, Aprovado a Pagar, Pago no Mês, Qtd. Pendente) + barras de progresso de orçamento por Centro de Custo + atalho para despesas pendentes.
  3. **`/expenses` (Gestão de Despesas):** Tabela paginada server-side (`keepPreviousData`), filtros por status, centro de custo e busca com debounce sincronizados na URL, botão **Exportar CSV** e **Drawer/Sheet lateral de conferência** mostrando:
     - Dados da despesa formatados em BRL;
     - Imagem do comprovante com botão de zoom/abrir em tela cheia;
     - Linha do tempo de `AuditLog`;
     - Botões contextuais: **Aprovar**, **Rejeitar** (abre campo de motivo obrigatório) e **Marcar como Pago**.
  4. **`/cost-centers`:** Listagem de centros de custo + modal de criação validado com `@expenseapp/shared`.

---

## 8. Especificação do App Mobile (`apps/mobile`)

* **Stack:** Expo (SDK atual estável), React Native, TypeScript, Expo Router, `@tanstack/react-query`, `react-hook-form`, `zod` (`@expenseapp/shared`), `expo-secure-store`, `expo-image-picker`, `expo-notifications`, `@react-native-async-storage/async-storage`, `@react-native-community/netinfo`.
* **Arquitetura MVVM Obrigatória por Feature:**
  ```text
  apps/mobile/src/
  ├── core/
  │   ├── api/httpClient.ts
  │   ├── offline/offlineQueue.ts        # Fila AsyncStorage + NetInfo + Idempotency-Key
  │   └── notifications/pushService.ts
  └── features/
      ├── auth/
      │   ├── models/
      │   ├── repositories/AuthRepository.ts
      │   ├── viewModels/useLoginViewModel.ts
      │   └── views/LoginScreen.tsx
      └── expenses/
          ├── models/
          ├── repositories/ExpenseRepository.ts
          ├── viewModels/
          │   ├── useExpensesListViewModel.ts      # useInfiniteQuery
          │   ├── useExpenseDetailViewModel.ts
          │   └── useCreateExpenseViewModel.ts     # Form + câmera + fila offline
          └── views/
              ├── ExpensesListScreen.tsx
              ├── ExpenseDetailScreen.tsx
              └── CreateExpenseScreen.tsx
  ```
* **Telas e Requisitos:**
  1. **Login:** Formulário + botão rápido *"Entrar como Colaborador (Ana — JrSistemas)"*. Persiste token em `expo-secure-store` e registra `expoPushToken` após login.
  2. **Lista de Despesas:** Filtro rápido por status, cards limpos com valor em BRL e badge de status, paginação com **scroll infinito (`useInfiniteQuery`)**, *pull-to-refresh* e banner de status offline/sincronização quando houver itens pendentes na fila local.
  3. **Detalhes da Despesa:** Foto do recibo em tela cheia, motivo de rejeição destacado (se `REJECTED`) e linha do tempo de auditoria.
  4. **Nova Despesa:** Formulário validado com Zod compartilhado, máscara monetária em centavos, seletor de centro de custo e captura de foto (`expo-image-picker` câmera/galeria). Gera UUID de `Idempotency-Key` no momento da submissão; se offline, enfileira localmente (payload + URI local da foto + `Idempotency-Key`) e sincroniza automaticamente ao reconectar.
  5. **Testes Unitários Mobile:** Testes dos ViewModels (`useCreateExpenseViewModel` e lógica da `offlineQueue`) com `ExpenseRepository` mockado.

---

## 9. Roteiro de Execução por Fases (Prompts Sugeridos)

### 9.1 Códigos de backlog (Trello) e commits

Os identificadores entre colchetes — **`[INFRA-01]`**, **`[API-02]`**, **`[WEB-03]`**, etc. — são **códigos de card do backlog** (board Trello do projeto). Eles **não** são rotas da API nem enums do domínio.

| Conceito | Significado |
| --- | --- |
| **Card** | Unidade de entrega com checklist, prazo e critério de pronto (detalhe no Trello). |
| **Fase §9** | Agrupamento sugerido para **um chat/sessão de implementação**; pode reunir **vários cards** (ex.: Fase 2 = `[API-02]` + `[API-03]`). |
| **Status** | Acompanhe *Concluído / Semana atual / Backlog* no Trello; o repositório guarda só o **mapa** e o escopo técnico. |

**Commits:** em entregas de card ou fase, cite o código no assunto — ex. `feat(api): [API-02] JWT, guards e RBAC` ou `feat(api): [API-02][API-03]` quando fechar a Fase 2 inteira. Refatorações e hotfixes fora do escopo do card não precisam do prefixo.

| Código | Título (resumo) | Fase §9 | Área |
| --- | --- | ---: | --- |
| `[INFRA-01]` | Setup do monorepo, Docker e `packages/shared` | 1 | Infra/Shared |
| `[API-01]` | Base NestJS, Prisma, migration e seed multi-tenant | 1 | Back-end |
| `[API-02]` | Autenticação JWT, multi-tenancy e RBAC | 2 | Back-end |
| `[API-03]` | Centros de custo e upload de comprovantes | 2 | Back-end |
| `[API-04]` | Core de despesas, paginação e idempotência | 3 | Back-end |
| `[API-05]` | Máquina de estados, push, dashboard e CSV | 3 | Back-end |
| `[QA-01]` | Testes da API, Swagger e CI | 4 | QA/DevOps |
| `[WEB-01]` | Setup Next.js, shadcn/ui, auth e acesso demo | 5 | Web |
| `[WEB-02]` | Dashboard gerencial e centros de custo | 5 | Web |
| `[WEB-03]` | Tabela de despesas com filtros e paginação server-side | 5 | Web |
| `[WEB-04]` | Conferência de recibos, aprovação/pagamento e export CSV | 5 | Web |
| `[MOB-01]` | Setup Expo, MVVM, auth e push token | 6 | Mobile |
| `[MOB-02]` | Listagem (scroll infinito) e detalhes/auditoria | 6 | Mobile |
| `[MOB-03]` | Nova despesa com câmera, upload e validação Zod | 6 | Mobile |
| `[MOB-04]` | Fila offline, push real e testes de ViewModel | 6 | Mobile |
| `[DEVOPS-01]` | Deploy de produção e Expo EAS Build/Update | 7 | QA/DevOps |
| `[DOCS-01]` | README, diagramas e 3 ADRs | 7 | Vitrine/Docs |
| `[DOCS-02]` | Vídeo demonstrativo, QA final e publicação | 7 | Vitrine/Docs |

### 9.2 Fases de execução (prompts sugeridos)

Execute **uma fase por chat** no Antigravity IDE para manter o contexto limpo e validar cada etapa:

### Fase 1 — Fundação & Banco (`[INFRA-01]` + `[API-01]`)
- Setup Monorepo (`pnpm`), `docker-compose.yml`, `packages/shared` (Zod + enums), `apps/api` base, `schema.prisma`, primeira migration e `prisma/seed.ts`.
- **Verificação:** `docker compose up -d && pnpm --filter @expenseapp/shared typecheck && pnpm --filter @expenseapp/api prisma migrate dev && pnpm --filter @expenseapp/api prisma db seed`.

### Fase 2 — API Auth, Centros de Custo & Upload (`[API-02]` + `[API-03]`)
- JWT auth (`JwtAuthGuard`), `@Roles()` / `RolesGuard`, `@CurrentUser()`, `ZodValidationPipe`, rotas `/auth/*`, `/cost-centers` e `/uploads/receipt`.
- **Verificação:** `pnpm --filter @expenseapp/api typecheck` e testes manuais/automatizados retornando `200`, `401` e `403`.

### Fase 3 — API Core de Despesas, Idempotência, Máquina de Estados & Dashboard (`[API-04]` + `[API-05]`)
- `IdempotencyInterceptor`, CRUD/paginação de despesas, `assertValidTransition`, transições `/approve`, `/reject`, `/pay` com `AuditLog`, Expo Push service, `/dashboard/summary` e `/expenses/export` (CSV).
- **Verificação:** `pnpm --filter @expenseapp/api typecheck`.

### Fase 4 — Testes da API, Swagger e CI (`[QA-01]`)
- Vitest + Supertest contra `postgres_test` (`5433`): testes unitários da máquina de estados + testes de integração cobrindo fluxo completo, idempotência no POST e **isolamento Multi-tenant (Empresa A vs Empresa B)**.
- Swagger em `/docs` e `.github/workflows/ci.yml`.
- **Verificação:** `pnpm --filter @expenseapp/api test` 100% verde.

### Fase 5 — Painel Web Completo (`[WEB-01]` a `[WEB-04]`)
- Next.js + Tailwind + `shadcn/ui`, login 1-clique, dashboard com orçamento, tabela paginada com filtros na URL, Drawer de conferência de recibo + ações + Export CSV.
- **Verificação:** `pnpm --filter @expenseapp/web typecheck && pnpm --filter @expenseapp/web build` + inspeção visual no navegador.

### Fase 6 — App Mobile MVVM & Offline (`[MOB-01]` a `[MOB-04]`)
- Expo + Expo Router em MVVM estrito, auth + push token, scroll infinito, detalhes/auditoria, nova despesa com câmera, fila offline com `NetInfo` + `Idempotency-Key` e testes unitários dos ViewModels.
- **Verificação:** `pnpm --filter @expenseapp/mobile typecheck && pnpm --filter @expenseapp/mobile test`.

### Fase 7 — Deploy, EAS & Documentação (`[DEVOPS-01]` + `[DOCS-01]` + `[DOCS-02]`)
- `eas.json` (`preview` APK + `production` + OTA), `README.md` com diagrama Mermaid e os 3 ADRs em `docs/adr/`.
- **Verificação:** `pnpm typecheck && pnpm build`; API e Web publicadas em HTTPS (migrations aplicadas, seed de demo se aplicável, CORS OK); `eas.json` com perfis `preview` e `production`; `docs/adr/001-*.md` … `003-*.md` presentes; fluxo ponta a ponta (despesa → aprovação → push) validado no ambiente publicado.
