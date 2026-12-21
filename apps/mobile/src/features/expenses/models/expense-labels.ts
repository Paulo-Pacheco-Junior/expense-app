import type {
  AuditAction,
  ExpenseCategory,
  ExpenseStatus,
} from '@expenseapp/shared';
import { EXPENSE_CATEGORIES } from '@expenseapp/shared';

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

export type ExpenseCategoryOption = {
  value: ExpenseCategory;
  label: string;
};

export const EXPENSE_CATEGORY_OPTIONS: ReadonlyArray<ExpenseCategoryOption> =
  EXPENSE_CATEGORIES.map((category) => ({
    value: category,
    label: EXPENSE_CATEGORY_LABEL[category],
  }));

export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  CREATED: 'Despesa criada',
  APPROVED: 'Despesa aprovada',
  REJECTED: 'Despesa rejeitada',
  PAID: 'Despesa marcada como paga',
};

export type ExpenseStatusFilter = ExpenseStatus | 'ALL';

export type ExpenseStatusFilterOption = {
  value: ExpenseStatusFilter;
  label: string;
};

export const EXPENSE_STATUS_FILTERS: ReadonlyArray<ExpenseStatusFilterOption> =
  [
    { value: 'ALL', label: 'Todas' },
    { value: 'PENDING', label: 'Pendente' },
    { value: 'APPROVED', label: 'Aprovada' },
    { value: 'REJECTED', label: 'Rejeitada' },
    { value: 'PAID', label: 'Paga' },
  ];
