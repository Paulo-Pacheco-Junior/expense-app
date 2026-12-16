import {
  EXPENSE_SEARCH_MAX_LENGTH,
  expenseStatusSchema,
  exportExpensesQuerySchema,
  listExpensesQuerySchema,
} from '@expenseapp/shared';
import type {
  ExpenseStatus,
  ExportExpensesQuery,
  ListExpensesQuery,
} from '@expenseapp/shared';
import { z } from 'zod';

const uuidSchema = z.string().uuid();

export const DEFAULT_EXPENSE_LIST_QUERY = listExpensesQuerySchema.parse({});

export type ExpenseListFilters = {
  page: number;
  status?: ExpenseStatus;
  costCenterId?: string;
  search?: string;
};

export function parseExpenseFilters(
  params: URLSearchParams,
): ExpenseListFilters {
  const pageRaw = params.get('page');
  const pageParsed = pageRaw
    ? z.coerce.number().int().min(1).safeParse(pageRaw)
    : null;
  const statusParsed = expenseStatusSchema.safeParse(params.get('status'));
  const costCenterParsed = uuidSchema.safeParse(params.get('costCenterId'));
  const search = params.get('search')?.trim() ?? '';
  const validSearch =
    search.length > 0 && search.length <= EXPENSE_SEARCH_MAX_LENGTH
      ? search
      : undefined;

  return {
    page: pageParsed?.success ? pageParsed.data : 1,
    status: statusParsed.success ? statusParsed.data : undefined,
    costCenterId: costCenterParsed.success ? costCenterParsed.data : undefined,
    search: validSearch,
  };
}

export function hasActiveExpenseFilters(filters: ExpenseListFilters): boolean {
  return Boolean(filters.status || filters.costCenterId || filters.search);
}

const EXPENSE_FILTER_PARAM_KEYS = [
  'page',
  'status',
  'costCenterId',
  'search',
] as const;

/**
 * Serializa apenas as chaves de filtro conhecidas, preservando os demais
 * parâmetros já presentes na URL (ex.: `expenseId`, parâmetros de campanha).
 */
export function serializeExpenseFilters(
  filters: ExpenseListFilters,
  base?: URLSearchParams | string,
): string {
  const params = new URLSearchParams(base);
  for (const key of EXPENSE_FILTER_PARAM_KEYS) {
    params.delete(key);
  }
  if (Number.isInteger(filters.page) && filters.page > 1) {
    params.set('page', String(filters.page));
  }
  const status = expenseStatusSchema.safeParse(filters.status);
  if (status.success) {
    params.set('status', status.data);
  }
  const costCenterId = uuidSchema.safeParse(filters.costCenterId);
  if (costCenterId.success) {
    params.set('costCenterId', costCenterId.data);
  }
  const search = filters.search?.trim();
  if (search) {
    params.set('search', search);
  }
  return params.toString();
}

/**
 * Devolve a query canônica das chaves de filtro sem descartar parâmetros
 * desconhecidos já presentes na URL.
 */
export function canonicalizeExpenseSearchParams(
  search: URLSearchParams | string,
): string {
  return serializeExpenseFilters(
    parseExpenseFilters(new URLSearchParams(search)),
    search,
  );
}

export function toListQuery(filters: ExpenseListFilters): ListExpensesQuery {
  return listExpensesQuerySchema.parse({
    page: filters.page,
    limit: DEFAULT_EXPENSE_LIST_QUERY.limit,
    status: filters.status,
    costCenterId: filters.costCenterId,
    search: filters.search,
  });
}

export function toExportQuery(
  filters: ExpenseListFilters,
): ExportExpensesQuery {
  return exportExpensesQuerySchema.parse({
    status: filters.status,
    costCenterId: filters.costCenterId,
    search: filters.search,
  });
}

export function serializeListQuery(query: ListExpensesQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(query.page));
  params.set('limit', String(query.limit));
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.costCenterId) {
    params.set('costCenterId', query.costCenterId);
  }
  if (query.search) {
    params.set('search', query.search);
  }
  return params.toString();
}

export function serializeExportQuery(query: ExportExpensesQuery): string {
  const params = new URLSearchParams();
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.costCenterId) {
    params.set('costCenterId', query.costCenterId);
  }
  if (query.search) {
    params.set('search', query.search);
  }
  return params.toString();
}
