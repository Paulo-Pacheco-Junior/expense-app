import type {
  AuditAction,
  ExpenseCategory,
  ExpenseStatus,
} from '@expenseapp/shared';

export const EXPENSE_STATUS_LABEL: Record<ExpenseStatus, string> = {
  PENDING: 'Pendente',
  APPROVED: 'Aprovada',
  REJECTED: 'Rejeitada',
  PAID: 'Paga',
};

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  FOOD: 'Alimentação',
  TRANSPORT: 'Transporte',
  LODGING: 'Hospedagem',
  SUPPLIES: 'Materiais',
  OTHER: 'Outros',
};

export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  CREATED: 'Despesa criada',
  APPROVED: 'Despesa aprovada',
  REJECTED: 'Despesa rejeitada',
  PAID: 'Despesa marcada como paga',
};
