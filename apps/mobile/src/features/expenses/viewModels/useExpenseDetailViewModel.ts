import { useQuery } from '@tanstack/react-query';
import type { ExpenseDetailDTO } from '@expenseapp/shared';
import { z } from 'zod';
import { useMemo } from 'react';
import { ApiError } from '@/core/api/httpClient';
import { shouldRetryApiQuery } from '@/core/api/queryRetry';
import { env } from '@/core/config/env';
import { useAuth } from '@/features/auth/AuthProvider';
import { expenseQueryKeys } from '../models/expense-query-keys';
import { buildReceiptSource } from '../models/receipt';
import type { ReceiptImageSource } from '../models/receipt';
import { expenseRepository } from '../repositories/ExpenseRepository';
import type { ExpenseRepository } from '../repositories/ExpenseRepository';

const expenseIdSchema = z.uuid();

const NOT_FOUND_MESSAGE =
  'Despesa não encontrada ou você não tem acesso a ela.';
const INVALID_MESSAGE = 'Despesa inválida.';
const GENERIC_ERROR_MESSAGE =
  'Não foi possível carregar a despesa. Tente novamente.';

export type ExpenseDetailStatus =
  'loading' | 'error' | 'not-found' | 'success' | 'invalid';

export function useExpenseDetailViewModel(
  expenseId: string | undefined,
  repository: ExpenseRepository = expenseRepository,
) {
  const { accessToken } = useAuth();
  const isIdValid =
    expenseId !== undefined && expenseIdSchema.safeParse(expenseId).success;

  const query = useQuery({
    queryKey: expenseQueryKeys.detail(expenseId ?? ''),
    queryFn: () => repository.findById(expenseId as string),
    enabled: isIdValid,
    retry: shouldRetryApiQuery,
  });

  const status: ExpenseDetailStatus = !isIdValid
    ? 'invalid'
    : query.isPending
      ? 'loading'
      : query.isError
        ? query.error instanceof ApiError && query.error.status === 404
          ? 'not-found'
          : 'error'
        : 'success';

  const errorMessage = useMemo(() => {
    if (status === 'invalid') {
      return INVALID_MESSAGE;
    }
    if (status === 'not-found') {
      return NOT_FOUND_MESSAGE;
    }
    if (status === 'error') {
      return query.error instanceof ApiError && query.error.message
        ? query.error.message
        : GENERIC_ERROR_MESSAGE;
    }
    return null;
  }, [query.error, status]);

  const detail: ExpenseDetailDTO | null = query.data ?? null;

  const receiptSource: ReceiptImageSource | null = useMemo(() => {
    if (!detail) {
      return null;
    }
    return buildReceiptSource({
      expenseId: detail.id,
      receiptUrl: detail.receiptUrl,
      accessToken,
      apiUrl: env.apiUrl,
    });
  }, [accessToken, detail]);

  return {
    status,
    detail,
    errorMessage,
    retry: () => query.refetch(),
    receiptSource,
  };
}
