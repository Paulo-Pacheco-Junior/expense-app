import type {
  ListExpensesQuery,
  PaginatedExpensesDTO,
} from '@expenseapp/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { ApiError } from '@/core/api/httpClient';
import { useAuth } from '@/features/auth/AuthProvider';
import { OfflineSyncContext } from '@/core/offline/OfflineSyncProvider';
import type { OfflineSyncSnapshot } from '@/core/offline/offlineBanner';
import { authUserFixture, buildExpenseListItem } from '../testing/fixtures';
import {
  EXPENSES_PAGE_SIZE,
  useExpensesListViewModel,
} from './useExpensesListViewModel';
import type { ExpenseRepository } from '../repositories/ExpenseRepository';

jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: jest.fn(),
}));

const mockUseAuth = jest.mocked(useAuth);

function mockAuthenticated() {
  mockUseAuth.mockReturnValue({
    status: 'authenticated',
    accessToken: 'token',
    user: authUserFixture,
    signIn: jest.fn(async () => undefined),
    signOut: jest.fn(async () => undefined),
  } as ReturnType<typeof useAuth>);
}

function createWrapper(sync?: OfflineSyncSnapshot) {
  const queryClient = new QueryClient({
    defaultOptions: {
      // gcTime Infinity evita o timer de GC que mantém o Jest vivo
      // depois do unmount; retryDelay 0 torna as retentativas imediatas.
      queries: { gcTime: Infinity, retryDelay: 0 },
    },
  });

  const Wrapper = ({ children }: PropsWithChildren) => {
    const tree = (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    if (!sync) {
      return tree;
    }
    return (
      <OfflineSyncContext.Provider value={sync}>
        {tree}
      </OfflineSyncContext.Provider>
    );
  };

  return Wrapper;
}

function pageOf(
  items: PaginatedExpensesDTO['data'],
  meta: PaginatedExpensesDTO['meta'],
): PaginatedExpensesDTO {
  return { data: items, meta };
}

function emptyMeta(page: number, totalPages = 1): PaginatedExpensesDTO['meta'] {
  return { page, limit: EXPENSES_PAGE_SIZE, total: 0, totalPages };
}

function createListRepository(
  list: ExpenseRepository['list'],
): ExpenseRepository {
  return {
    list,
    findById: jest.fn(),
    create: jest.fn(),
  };
}

async function renderListViewModel(
  repository: ExpenseRepository,
  sync?: OfflineSyncSnapshot,
) {
  return renderHook(() => useExpensesListViewModel(repository), {
    wrapper: createWrapper(sync),
  });
}

beforeEach(() => {
  mockAuthenticated();
});

describe('useExpensesListViewModel', () => {
  it('carrega a página 1 sem status e expõe os itens', async () => {
    const item = buildExpenseListItem();
    const list = jest.fn(async () =>
      pageOf([item], { ...emptyMeta(1), total: 1 }),
    );
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    expect(list).toHaveBeenCalledWith({ page: 1, limit: EXPENSES_PAGE_SIZE });
    expect(result.current.expenses).toEqual([item]);
    expect(result.current.total).toBe(1);
    expect(result.current.user).toEqual(authUserFixture);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('não busca página 2 quando não há próxima página', async () => {
    const list = jest.fn(async () => pageOf([], emptyMeta(1, 1)));
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    await act(async () => {
      result.current.loadMore();
    });

    expect(list).toHaveBeenCalledTimes(1);
  });

  it('busca a página 2 e não repete chamadas concorrentes', async () => {
    const first = buildExpenseListItem({
      id: '11111111-1111-4111-8111-111111111111',
    });
    const second = buildExpenseListItem({
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Corrida para o aeroporto',
    });
    const list = jest.fn(async (query: ListExpensesQuery) => {
      if (query.page === 1) {
        return pageOf([first], { ...emptyMeta(1, 2), total: 2 });
      }
      return pageOf([second], { ...emptyMeta(2, 2), total: 2 });
    });
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    await act(async () => {
      result.current.loadMore();
      result.current.loadMore();
    });

    await waitFor(() => {
      expect(result.current.expenses).toEqual([first, second]);
    });

    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith({
      page: 2,
      limit: EXPENSES_PAGE_SIZE,
    });
    expect(result.current.hasNextPage).toBe(false);

    // Todas as páginas carregadas: loadMore não dispara nova chamada.
    await act(async () => {
      result.current.loadMore();
    });
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('para quando meta.page alcança meta.totalPages', async () => {
    const list = jest.fn(async (query: ListExpensesQuery) =>
      query.page === 1
        ? pageOf([], { ...emptyMeta(1, 2), total: 2 })
        : pageOf([], { ...emptyMeta(2, 2), total: 2 }),
    );
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.hasNextPage).toBe(false);
    });

    expect(list).toHaveBeenCalledTimes(2);

    await act(async () => {
      result.current.loadMore();
    });

    expect(list).toHaveBeenCalledTimes(2);
  });

  it('envia status ao filtrar e volta a omitir status em "Todas"', async () => {
    const list = jest.fn(async () => pageOf([], emptyMeta(1)));
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    await act(async () => {
      result.current.selectStatus('REJECTED');
    });
    await waitFor(() => {
      expect(list).toHaveBeenLastCalledWith({
        page: 1,
        limit: EXPENSES_PAGE_SIZE,
        status: 'REJECTED',
      });
    });

    await act(async () => {
      result.current.selectStatus('ALL');
    });
    await waitFor(() => {
      expect(list).toHaveBeenLastCalledWith({
        page: 1,
        limit: EXPENSES_PAGE_SIZE,
      });
    });
  });

  it('deduplica itens por id entre páginas', async () => {
    const duplicated = buildExpenseListItem();
    const unique = buildExpenseListItem({
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Hospedagem em evento',
    });
    const list = jest.fn(async (query: ListExpensesQuery) => {
      if (query.page === 1) {
        return pageOf([duplicated], { ...emptyMeta(1, 2), total: 3 });
      }
      return pageOf([duplicated, unique], { ...emptyMeta(2, 2), total: 3 });
    });
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.expenses).toEqual([duplicated, unique]);
    });
  });

  it('refresh chama o repositório novamente com a mesma query', async () => {
    const list = jest.fn(async () => pageOf([], emptyMeta(1)));
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    await act(async () => {
      await result.current.refresh();
    });

    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith({
      page: 1,
      limit: EXPENSES_PAGE_SIZE,
    });
  });

  it('expõe a mensagem da API em um erro inicial e retry refaz a chamada', async () => {
    const list = jest.fn(async () => {
      throw new ApiError(403, 'FORBIDDEN', 'Você não tem acesso.');
    });
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialError).toBe(true);
    });

    expect(result.current.expenses).toEqual([]);
    expect(result.current.errorMessage).toBe('Você não tem acesso.');
    expect(result.current.isInitialLoading).toBe(false);

    await act(async () => {
      await result.current.retry();
    });

    expect(list).toHaveBeenCalledTimes(2);
  });

  it('mantém os itens carregados quando a próxima página falha e recupera no retry', async () => {
    const first = buildExpenseListItem();
    const second = buildExpenseListItem({
      id: '22222222-2222-4222-8222-222222222222',
    });
    let failNextPage = true;
    const list = jest.fn(async (query: ListExpensesQuery) => {
      if (query.page === 1) {
        return pageOf([first], { ...emptyMeta(1, 2), total: 2 });
      }
      if (failNextPage) {
        throw new ApiError(403, 'FORBIDDEN', 'Sem acesso à página 2.');
      }
      return pageOf([second], { ...emptyMeta(2, 2), total: 2 });
    });
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.nextPageError).not.toBeNull();
    });

    expect(result.current.expenses).toEqual([first]);
    expect(result.current.isInitialError).toBe(false);
    expect(result.current.nextPageError).toBe('Sem acesso à página 2.');
    // A falha é da próxima página, não do refresh.
    expect(result.current.refreshError).toBeNull();

    failNextPage = false;
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.nextPageError).toBeNull();
    });

    expect(result.current.expenses).toEqual([first, second]);
  });

  it('trata falha de pull-to-refresh separadamente do erro de próxima página em lista de uma página', async () => {
    const item = buildExpenseListItem();
    let failRefresh = false;
    const list = jest.fn(async () => {
      if (failRefresh) {
        throw new ApiError(
          403,
          'FORBIDDEN',
          'Não foi possível atualizar agora.',
        );
      }
      return pageOf([item], { ...emptyMeta(1), total: 1 });
    });
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    failRefresh = true;
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => {
      expect(result.current.refreshError).toBe(
        'Não foi possível atualizar agora.',
      );
    });

    // Itens preservados, sem erro de próxima página e sem botão morto.
    expect(result.current.expenses).toEqual([item]);
    expect(result.current.isInitialError).toBe(false);
    expect(result.current.nextPageError).toBeNull();
    expect(result.current.hasNextPage).toBe(false);

    await act(async () => {
      result.current.loadMore();
    });
    expect(list).toHaveBeenCalledTimes(2);

    failRefresh = false;
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => {
      expect(result.current.refreshError).toBeNull();
    });

    expect(result.current.expenses).toEqual([item]);
  });

  it('não bloqueia o scroll infinito quando o refresh falha em lista com várias páginas', async () => {
    const first = buildExpenseListItem();
    const second = buildExpenseListItem({
      id: '22222222-2222-4222-8222-222222222222',
    });
    let failRefresh = false;
    const list = jest.fn(async (query: ListExpensesQuery) => {
      if (failRefresh) {
        throw new ApiError(
          403,
          'FORBIDDEN',
          'Não foi possível atualizar agora.',
        );
      }
      return query.page === 1
        ? pageOf([first], { ...emptyMeta(1, 2), total: 2 })
        : pageOf([second], { ...emptyMeta(2, 2), total: 2 });
    });
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    failRefresh = true;
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => {
      expect(result.current.refreshError).toBe(
        'Não foi possível atualizar agora.',
      );
    });

    expect(result.current.nextPageError).toBeNull();
    expect(result.current.expenses).toEqual([first]);

    // O caminho do scroll infinito segue independente da falha do refresh.
    failRefresh = false;
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.expenses).toEqual([first, second]);
    });
    expect(result.current.refreshError).toBeNull();
  });

  it('retorna ao estado de carregamento durante a nova tentativa do erro inicial', async () => {
    const item = buildExpenseListItem();
    let failFirst = true;
    let resolveRetry: ((page: PaginatedExpensesDTO) => void) | undefined;
    const list = jest.fn(async () => {
      if (failFirst) {
        failFirst = false;
        throw new ApiError(403, 'FORBIDDEN', 'Você não tem acesso.');
      }
      return new Promise<PaginatedExpensesDTO>((resolve) => {
        resolveRetry = resolve;
      });
    });
    const { result } = await renderListViewModel(createListRepository(list));

    await waitFor(() => {
      expect(result.current.isInitialError).toBe(true);
    });

    let retryPromise: Promise<unknown> | undefined;
    await act(async () => {
      retryPromise = result.current.retry();
    });

    // O TanStack v5 reseta status para pending quando o refetch começa
    // sem dados: a tela volta ao loading, dando feedback imediato e
    // retirando o botão de retry (sem risco de toque duplicado).
    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(true);
      expect(result.current.isInitialError).toBe(false);
    });

    await act(async () => {
      resolveRetry?.(pageOf([item], { ...emptyMeta(1), total: 1 }));
      await retryPromise;
    });
    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
      expect(result.current.isInitialError).toBe(false);
    });

    expect(result.current.expenses).toEqual([item]);
  });

  it('expõe os três estados do banner de sincronização e o erro da fila', async () => {
    const list = jest.fn(async () => pageOf([], emptyMeta(1)));
    const repository = createListRepository(list);

    const offline = await renderListViewModel(repository, {
      isOffline: true,
      isSyncing: false,
      pendingCount: 2,
      syncingCount: 0,
      failedItems: [],
    });
    await waitFor(() => {
      expect(offline.result.current.isInitialLoading).toBe(false);
    });
    expect(offline.result.current.offlineInfoMessage).toBe(
      'Sem conexão · 2 despesas aguardando sincronização',
    );
    expect(offline.result.current.offlineErrorMessage).toBeNull();

    const syncing = await renderListViewModel(repository, {
      isOffline: false,
      isSyncing: true,
      pendingCount: 0,
      syncingCount: 1,
      failedItems: [],
    });
    await waitFor(() => {
      expect(syncing.result.current.isInitialLoading).toBe(false);
    });
    expect(syncing.result.current.offlineInfoMessage).toBe(
      'Sincronizando 1 despesa...',
    );

    const waiting = await renderListViewModel(repository, {
      isOffline: false,
      isSyncing: false,
      pendingCount: 1,
      syncingCount: 0,
      failedItems: [{ id: 'item-1', lastError: 'Título inválido' }],
    });
    await waitFor(() => {
      expect(waiting.result.current.isInitialLoading).toBe(false);
    });
    expect(waiting.result.current.offlineInfoMessage).toBe(
      '1 despesa aguardando sincronização',
    );
    expect(waiting.result.current.offlineErrorMessage).toBe('Título inválido');
  });

  it('expõe ação manual de sincronização para itens pending', async () => {
    const list = jest.fn(async () => pageOf([], emptyMeta(1)));
    const repository = createListRepository(list);
    const syncPending = jest.fn();

    const { result } = await renderListViewModel(repository, {
      isOffline: false,
      isSyncing: false,
      pendingCount: 2,
      syncingCount: 0,
      failedItems: [],
      syncPending,
    });
    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });

    expect(result.current.canSyncOfflinePending).toBe(true);
    // Sem atualização de estado: chama direto, sem act.
    result.current.syncOfflinePending();
    expect(syncPending).toHaveBeenCalledTimes(1);
  });

  it('não oferece sincronização manual offline nem durante o drain', async () => {
    const list = jest.fn(async () => pageOf([], emptyMeta(1)));
    const repository = createListRepository(list);
    const syncPending = jest.fn();

    const offline = await renderListViewModel(repository, {
      isOffline: true,
      isSyncing: false,
      pendingCount: 1,
      syncingCount: 0,
      failedItems: [],
      syncPending,
    });
    await waitFor(() => {
      expect(offline.result.current.isInitialLoading).toBe(false);
    });
    expect(offline.result.current.canSyncOfflinePending).toBe(false);

    const syncing = await renderListViewModel(repository, {
      isOffline: false,
      isSyncing: true,
      pendingCount: 0,
      syncingCount: 1,
      failedItems: [],
      syncPending,
    });
    await waitFor(() => {
      expect(syncing.result.current.isInitialLoading).toBe(false);
    });
    expect(syncing.result.current.canSyncOfflinePending).toBe(false);
    expect(syncPending).not.toHaveBeenCalled();
  });
});
