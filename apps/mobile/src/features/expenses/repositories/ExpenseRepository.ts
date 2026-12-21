import {
  createExpenseSchema,
  expenseDetailSchema,
  expenseSchema,
  listExpensesQuerySchema,
  paginatedExpensesSchema,
} from '@expenseapp/shared';
import type {
  CreateExpenseInput,
  ExpenseDetailDTO,
  ExpenseDTO,
  ListExpensesQuery,
  PaginatedExpensesDTO,
} from '@expenseapp/shared';
import { apiRequest } from '@/core/api/httpClient';

export interface ExpenseRepository {
  list(query: ListExpensesQuery): Promise<PaginatedExpensesDTO>;
  findById(id: string): Promise<ExpenseDetailDTO>;
  /**
   * Cria uma despesa com suporte a idempotência: a chave vira o header
   * `Idempotency-Key` e o corpo é validado por `createExpenseSchema`
   * antes de sair do cliente.
   */
  create(
    input: CreateExpenseInput,
    idempotencyKey: string,
  ): Promise<ExpenseDTO>;
}

type QueryPair = [key: string, value: string];

/**
 * Serializa a query de listagem par a par, sem depender de
 * `URLSearchParams`, para não codificar duas vezes e omitir
 * explicitamente os campos indefinidos (ex.: `status`).
 */
function buildListQueryString(query: ListExpensesQuery): string {
  const pairs: QueryPair[] = [
    ['page', String(query.page)],
    ['limit', String(query.limit)],
  ];

  if (query.status !== undefined) {
    pairs.push(['status', query.status]);
  }
  if (query.costCenterId !== undefined) {
    pairs.push(['costCenterId', query.costCenterId]);
  }
  if (query.search !== undefined) {
    pairs.push(['search', query.search]);
  }

  return pairs
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
}

export const expenseRepository: ExpenseRepository = {
  list: (query) => {
    const parsedQuery = listExpensesQuerySchema.parse(query);

    return apiRequest(
      `/expenses?${buildListQueryString(parsedQuery)}`,
      paginatedExpensesSchema,
    );
  },
  findById: (id) =>
    apiRequest(`/expenses/${encodeURIComponent(id)}`, expenseDetailSchema),
  create: (input, idempotencyKey) =>
    apiRequest('/expenses', expenseSchema, {
      method: 'POST',
      body: createExpenseSchema.parse(input),
      headers: { 'Idempotency-Key': idempotencyKey },
    }),
};
