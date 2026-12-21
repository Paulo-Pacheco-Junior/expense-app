import type {
  AuditLogDTO,
  AuthUser,
  CostCenterDTO,
  ExpenseDetailDTO,
  ExpenseDTO,
  ExpenseListItemDTO,
} from '@expenseapp/shared';
import type { ReceiptFile } from '../models/receipt-upload';

/**
 * Fixtures válidas perante os schemas de `@expenseapp/shared`, usadas
 * pelos testes da feature de despesas (repository, ViewModels e Views).
 */

export const authUserFixture: AuthUser = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Ana Silva',
  email: 'ana@jrsistemas.com.br',
  role: 'EMPLOYEE',
  organization: {
    id: '55555555-5555-4555-8555-555555555555',
    name: 'JrSistemas',
    slug: 'jrsistemas',
  },
};

export function buildExpenseListItem(
  overrides: Partial<ExpenseListItemDTO> = {},
): ExpenseListItemDTO {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId: '55555555-5555-4555-8555-555555555555',
    userId: '44444444-4444-4444-8444-444444444444',
    costCenterId: '66666666-6666-4666-8666-666666666666',
    title: 'Almoço com cliente',
    description: null,
    amountCents: 8550,
    category: 'FOOD',
    status: 'PENDING',
    expenseDate: '2026-12-10T12:00:00.000Z',
    receiptUrl: 'http://localhost:3333/uploads/receipts/comprovante.jpg',
    rejectionReason: null,
    createdAt: '2026-12-11T14:00:00.000Z',
    updatedAt: '2026-12-11T14:00:00.000Z',
    user: {
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Ana Silva',
      email: 'ana@jrsistemas.com.br',
      role: 'EMPLOYEE',
    },
    costCenter: {
      id: '66666666-6666-4666-8666-666666666666',
      name: 'Comercial',
      code: 'COM',
      active: true,
    },
    ...overrides,
  };
}

export function buildAuditLog(
  overrides: Partial<AuditLogDTO> = {},
): AuditLogDTO {
  return {
    id: '77777777-7777-4777-8777-777777777777',
    organizationId: '55555555-5555-4555-8555-555555555555',
    expenseId: '11111111-1111-4111-8111-111111111111',
    actorId: '44444444-4444-4444-8444-444444444444',
    action: 'CREATED',
    fromStatus: null,
    toStatus: 'PENDING',
    note: null,
    createdAt: '2026-12-11T14:00:00.000Z',
    actor: {
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Ana Silva',
      email: 'ana@jrsistemas.com.br',
      role: 'EMPLOYEE',
    },
    ...overrides,
  };
}

export function buildExpenseDetail(
  overrides: Partial<ExpenseDetailDTO> = {},
): ExpenseDetailDTO {
  return {
    ...buildExpenseListItem(),
    costCenter: {
      id: '66666666-6666-4666-8666-666666666666',
      organizationId: '55555555-5555-4555-8555-555555555555',
      name: 'Comercial',
      code: 'COM',
      monthlyBudgetCents: null,
      active: true,
      createdAt: '2026-01-05T10:00:00.000Z',
    },
    auditLogs: [buildAuditLog()],
    ...overrides,
  };
}

export function buildCostCenter(
  overrides: Partial<CostCenterDTO> = {},
): CostCenterDTO {
  return {
    id: '66666666-6666-4666-8666-666666666666',
    organizationId: '55555555-5555-4555-8555-555555555555',
    name: 'Comercial',
    code: 'COM',
    monthlyBudgetCents: null,
    active: true,
    createdAt: '2026-01-05T10:00:00.000Z',
    ...overrides,
  };
}

export function buildExpenseDTO(
  overrides: Partial<ExpenseDTO> = {},
): ExpenseDTO {
  const {
    user: _user,
    costCenter: _costCenter,
    ...expense
  } = buildExpenseListItem();
  return { ...expense, ...overrides };
}

export function buildReceiptFile(
  overrides: Partial<ReceiptFile> = {},
): ReceiptFile {
  return {
    uri: 'file:///cache/comprovante.jpg',
    name: 'comprovante.jpg',
    type: 'image/jpeg',
    ...overrides,
  };
}
