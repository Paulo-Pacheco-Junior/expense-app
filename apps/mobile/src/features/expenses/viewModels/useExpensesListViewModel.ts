import { useInfiniteQuery } from '@tanstack/react-query';
import type {
  ExpenseListItemDTO,
  PaginatedExpensesDTO,
} from '@expenseapp/shared';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/core/api/httpClient';
import { shouldRetryApiQuery } from '@/core/api/queryRetry';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  useOfflineBannerMessages,
  useOfflineSync,
} from '@/core/offline/OfflineSyncProvider';
import { deleteQueuedReceipt } from '@/core/offline/offlineReceiptFile';
import {
  discardOfflineQueueItem,
  retryFailedOfflineItem,
} from '@/core/offline/offlineQueue';
import type { ExpenseStatusFilter } from '../models/expense-labels';
import { expenseQueryKeys } from '../models/expense-query-keys';
import { expenseRepository } from '../repositories/ExpenseRepository';
import type { ExpenseRepository } from '../repositories/ExpenseRepository';

export const EXPENSES_PAGE_SIZE = 20;

const INITIAL_ERROR_FALLBACK =
  'Não foi possível carregar as despesas. Tente novamente.';
const NEXT_PAGE_ERROR_FALLBACK =
  'Não foi possível carregar mais despesas. Tente novamente.';
const REFRESH_ERROR_FALLBACK =
  'Não foi possível atualizar as despesas. Tente novamente.';

/**
 * Achata as páginas preservando a ordem e deduplicando por id: se a
 * lista mudar no servidor entre duas páginas, um item pode reaparecer.
 */
function collectExpenses(
  pages: ReadonlyArray<PaginatedExpensesDTO>,
): ExpenseListItemDTO[] {
  const seen = new Set<string>();
  const expenses: ExpenseListItemDTO[] = [];

  for (const page of pages) {
    for (const expense of page.data) {
      if (seen.has(expense.id)) {
        continue;
      }
      seen.add(expense.id);
      expenses.push(expense);
    }
  }

  return expenses;
}

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.message) {
    return error.message;
  }
  return fallback;
}

export function useExpensesListViewModel(
  repository: ExpenseRepository = expenseRepository,
) {
  const { user, signOut } = useAuth();
  const offlineSync = useOfflineSync();
  const offlineBanner = useOfflineBannerMessages();
  const [statusFilter, setStatusFilter] = useState<ExpenseStatusFilter>('ALL');
  const isLoadingMoreRef = useRef(false);

  const query = useInfiniteQuery({
    queryKey: expenseQueryKeys.list(statusFilter),
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      repository.list({
        page: pageParam,
        limit: EXPENSES_PAGE_SIZE,
        ...(statusFilter === 'ALL' ? {} : { status: statusFilter }),
      }),
    getNextPageParam: (lastPage) =>
      lastPage.meta.page < lastPage.meta.totalPages
        ? lastPage.meta.page + 1
        : undefined,
    retry: shouldRetryApiQuery,
  });

  const expenses = useMemo(
    () => collectExpenses(query.data?.pages ?? []),
    [query.data],
  );

  const selectStatus = useCallback((status: ExpenseStatusFilter) => {
    setStatusFilter(status);
  }, []);

  const refresh = useCallback(() => query.refetch(), [query]);

  const retry = useCallback(() => query.refetch(), [query]);

  const retryOfflineItem = useCallback((id: string) => {
    void retryFailedOfflineItem(id);
  }, []);

  const discardOfflineItem = useCallback((id: string) => {
    void discardOfflineQueueItem(id, deleteQueuedReceipt);
  }, []);

  // Ação manual do banner: tenta drenar as pendências (item pausado
  // por 5xx/timeout volta a `pending` sem retry automático in-app).
  const syncOfflinePending = useCallback(() => {
    offlineSync.syncPending?.();
  }, [offlineSync.syncPending]);

  const canSyncOfflinePending =
    !offlineSync.isOffline &&
    offlineSync.pendingCount > 0 &&
    !offlineSync.isSyncing;

  const loadMore = useCallback(() => {
    // O ref protege contra chamadas concorrentes no mesmo tick
    // (ex.: onEndReached disparando duas vezes antes do re-render).
    if (isLoadingMoreRef.current) {
      return;
    }
    if (
      !query.hasNextPage ||
      query.isPending ||
      query.isFetching ||
      query.isFetchingNextPage
    ) {
      return;
    }

    isLoadingMoreRef.current = true;
    void query.fetchNextPage().finally(() => {
      isLoadingMoreRef.current = false;
    });
  }, [query]);

  const isInitialError = query.isError && query.data === undefined;
  // Erro de próxima página: apenas quando a própria busca da página
  // seguinte falhou (v5 expõe `isFetchNextPageError` para isso). Uma
  // falha de refetch/refresh com dados em cache NÃO cai aqui.
  const nextPageError = query.isFetchNextPageError
    ? extractErrorMessage(query.error, NEXT_PAGE_ERROR_FALLBACK)
    : null;
  // Falha de pull-to-refresh (ou revalidação) com itens já na tela:
  // os dados antigos permanecem e o retry repete o refresh.
  const refreshError =
    query.isError && !isInitialError && !query.isFetchNextPageError
      ? extractErrorMessage(query.error, REFRESH_ERROR_FALLBACK)
      : null;

  return {
    user,
    signOut,
    statusFilter,
    selectStatus,
    expenses,
    total: query.data?.pages.at(-1)?.meta.total ?? 0,
    isInitialLoading: query.isPending,
    isInitialError,
    errorMessage: isInitialError
      ? extractErrorMessage(query.error, INITIAL_ERROR_FALLBACK)
      : null,
    retry,
    isRefreshing: query.isRefetching,
    refresh,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage,
    loadMore,
    nextPageError,
    refreshError,
    offlineInfoMessage: offlineBanner.infoMessage,
    offlineErrorMessage: offlineBanner.errorMessage,
    offlineFailures: offlineSync.failedItems,
    canSyncOfflinePending,
    syncOfflinePending,
    retryOfflineItem,
    discardOfflineItem,
  };
}
