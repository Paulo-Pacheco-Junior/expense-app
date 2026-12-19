import type { ExpenseStatusFilter } from './expense-labels';

/**
 * Query keys do domínio de despesas. A hierarquia permite invalidar
 * tudo (`all`), apenas listas (`lists`) ou apenas detalhes (`details`)
 * em cards futuros (ex.: MOB-03 após criar uma despesa).
 */
export const expenseQueryKeys = {
  all: ['expenses'] as const,
  lists: () => [...expenseQueryKeys.all, 'list'] as const,
  list: (statusFilter: ExpenseStatusFilter) =>
    [...expenseQueryKeys.lists(), statusFilter] as const,
  details: () => [...expenseQueryKeys.all, 'detail'] as const,
  detail: (id: string) => [...expenseQueryKeys.details(), id] as const,
};
