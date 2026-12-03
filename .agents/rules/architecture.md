---
trigger: always_on
---

# Regras Arquiteturais Inegociáveis — expenseapp

1. **Monorepo com `pnpm` workspaces:** `packages/shared`, `apps/api` (**NestJS** + Prisma), `apps/web` (Next.js), `apps/mobile` (Expo).
2. **Contratos Compartilhados (`@expenseapp/shared`):** Todos os schemas **Zod**, enums e tipos de entrada/saída residem em `packages/shared` e são consumidos pela API, Web e Mobile.
3. **Precisão Monetária:** Valores monetários nunca usam `float` ou `decimal`. Armazene, calcule e trafegue sempre em centavos inteiros (`amountCents: number`). Ex.: R$ 85,50 = `8550`.
4. **Multi-tenancy Estrito:** Toda entidade de negócio carrega `organizationId`. O `organizationId` é extraído exclusivamente do JWT (`request.user` / `@CurrentUser()`) — **nunca** do `body` ou `query`. Tentativas de acessar recursos de outra organização devem retornar `404 Not Found` (não `403`, para não vazar existência).
5. **RBAC:** Dois perfis (`EMPLOYEE` e `MANAGER`). `EMPLOYEE` só visualiza e cria as próprias despesas; `MANAGER` visualiza, aprova, rejeita, marca como paga e gerencia centros de custo da sua organização (via `JwtAuthGuard` + `RolesGuard` / `@Roles()`).
6. **Máquina de Estados & Auditoria ACID:**
   - Transições válidas: `PENDING -> APPROVED`, `PENDING -> REJECTED`, `APPROVED -> PAID`.
   - Estados terminais (`REJECTED`, `PAID`) rejeitam qualquer transição com `409 Conflict`.
   - Toda criação ou mudança de status grava um registro imutável em `AuditLog` dentro da mesma transação Prisma (`this.prisma.$transaction`).
7. **Idempotência no POST:** `POST /api/v1/expenses` suporta o header `Idempotency-Key`. Chaves repetidas dentro da mesma organização retornam o status e o JSON salvos em `IdempotencyKey` sem duplicar a despesa.
8. **Push Notifications fora da transação:** Conclua o `commit` no PostgreSQL primeiro; dispare a Expo Push API em seguida dentro de um `try/catch` com log, garantindo que falhas externas nunca revertam operações financeiras.
9. **Mobile em MVVM Estrito:** Separação explícita por feature em `views/`, `viewModels/`, `repositories/` e `models/`. Views devem ser declarativas e não conter chamadas HTTP ou lógica de negócio direta; ViewModels encapsulam estado e regras via custom hooks testáveis.
10. **Formato Padrão de Erros da API (`AppError` + `AllExceptionsFilter`):**
    ```json
    {
      "code": "INVALID_STATUS_TRANSITION",
      "message": "Mensagem clara em português",
      "details": null
    }
    ```
