import type { ExpenseDetailDTO } from '@expenseapp/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { ApiError } from '@/core/api/httpClient';
import { useAuth } from '@/features/auth/AuthProvider';
import { buildExpenseDetail } from '../testing/fixtures';
import { useExpenseDetailViewModel } from './useExpenseDetailViewModel';
import type { ExpenseRepository } from '../repositories/ExpenseRepository';

jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@/core/config/env', () => ({
  env: { apiUrl: 'http://test-api.local/api/v1' },
}));

const mockUseAuth = jest.mocked(useAuth);

const EXPENSE_ID = '11111111-1111-4111-8111-111111111111';

function mockAuthenticated(accessToken: string | null = 'token-123') {
  mockUseAuth.mockReturnValue({
    status: 'authenticated',
    accessToken,
    user: null,
    signIn: jest.fn(async () => undefined),
    signOut: jest.fn(async () => undefined),
  } as ReturnType<typeof useAuth>);
}

function createDetailRepository(findById: jest.Mock): ExpenseRepository {
  return { list: jest.fn(), findById, create: jest.fn() };
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      // gcTime Infinity evita o timer de GC que mantém o Jest vivo
      // depois do unmount; retryDelay 0 torna as retentativas imediatas.
      queries: { gcTime: Infinity, retryDelay: 0 },
    },
  });

  const Wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  return Wrapper;
}

beforeEach(() => {
  mockAuthenticated();
});

describe('useExpenseDetailViewModel', () => {
  it('retorna o detalhe e monta a fonte autenticada do comprovante', async () => {
    const detail = buildExpenseDetail();
    const { result } = await renderHook(
      () =>
        useExpenseDetailViewModel(
          EXPENSE_ID,
          createDetailRepository(jest.fn(async () => detail)),
        ),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });

    expect(result.current.detail).toEqual(detail);
    expect(result.current.receiptSource).toEqual({
      uri: `http://test-api.local/api/v1/expenses/${EXPENSE_ID}/receipt`,
      headers: { Authorization: 'Bearer token-123' },
    });
    expect(result.current.errorMessage).toBeNull();
  });

  it('retorna receiptSource null quando o receiptUrl não passa na allowlist', async () => {
    const detail = buildExpenseDetail({
      receiptUrl: 'http://localhost:3333/fora/da/pasta/imagem.pdf',
    });
    const { result } = await renderHook(
      () =>
        useExpenseDetailViewModel(
          EXPENSE_ID,
          createDetailRepository(jest.fn(async () => detail)),
        ),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });

    expect(result.current.receiptSource).toBeNull();
  });

  it('retorna receiptSource null sem access token', async () => {
    mockAuthenticated(null);
    const detail = buildExpenseDetail();
    const { result } = await renderHook(
      () =>
        useExpenseDetailViewModel(
          EXPENSE_ID,
          createDetailRepository(jest.fn(async () => detail)),
        ),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });

    expect(result.current.receiptSource).toBeNull();
  });

  it('expõe estado not-found com mensagem amigável em um 404', async () => {
    const findById = jest.fn(async () => {
      throw new ApiError(404, 'NOT_FOUND', 'Despesa não encontrada.');
    });
    const { result } = await renderHook(
      () =>
        useExpenseDetailViewModel(EXPENSE_ID, createDetailRepository(findById)),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.status).toBe('not-found');
    });

    expect(result.current.detail).toBeNull();
    expect(result.current.receiptSource).toBeNull();
    expect(result.current.errorMessage).toBe(
      'Despesa não encontrada ou você não tem acesso a ela.',
    );
    // 404 é 4xx: a query não repetiu a chamada.
    expect(findById).toHaveBeenCalledTimes(1);
  });

  it('expõe estado error, tenta uma vez em falha de rede e refaz no retry', async () => {
    const findById = jest.fn(async () => {
      throw new ApiError(0, 'NETWORK_ERROR', 'Falha de conexão.');
    });
    const { result } = await renderHook(
      () =>
        useExpenseDetailViewModel(EXPENSE_ID, createDetailRepository(findById)),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });

    expect(result.current.errorMessage).toBe('Falha de conexão.');
    // Falha de rede: uma tentativa automática a mais antes do erro.
    expect(findById).toHaveBeenCalledTimes(2);

    await act(async () => {
      const retried = result.current.retry();
      expect(retried).toBeInstanceOf(Promise);
      await retried;
    });

    // Falha de rede: a tentativa manual também tem direito ao retry
    // automático da policy (2 chamadas + 2 do carregamento inicial).
    expect(findById).toHaveBeenCalledTimes(4);
  });

  it('retorna ao estado de loading durante a nova tentativa do detalhe', async () => {
    const detail = buildExpenseDetail();
    let failFirst = true;
    let resolveRetry: ((value: ExpenseDetailDTO) => void) | undefined;
    const findById = jest.fn(async () => {
      if (failFirst) {
        failFirst = false;
        throw new ApiError(403, 'FORBIDDEN', 'Sem acesso.');
      }
      return new Promise<ExpenseDetailDTO>((resolve) => {
        resolveRetry = resolve;
      });
    });
    const { result } = await renderHook(
      () =>
        useExpenseDetailViewModel(EXPENSE_ID, createDetailRepository(findById)),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });

    let retryPromise: Promise<unknown> | undefined;
    await act(async () => {
      retryPromise = result.current.retry();
    });

    // O TanStack v5 reseta status para pending quando o refetch começa
    // sem dados: a tela volta ao "Carregando despesa...", com feedback
    // imediato e sem botão de retry visível.
    await waitFor(() => {
      expect(result.current.status).toBe('loading');
    });

    await act(async () => {
      resolveRetry?.(detail);
      await retryPromise;
    });
    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });

    expect(result.current.detail).toEqual(detail);
  });

  it('não consulta o repositório quando o id é inválido ou ausente', async () => {
    const findById = jest.fn(async () => buildExpenseDetail());

    const invalid = await renderHook(
      () =>
        useExpenseDetailViewModel(
          'não-é-uuid',
          createDetailRepository(findById),
        ),
      { wrapper: createWrapper() },
    );

    expect(invalid.result.current.status).toBe('invalid');
    expect(invalid.result.current.errorMessage).toBe('Despesa inválida.');

    const missing = await renderHook(
      () =>
        useExpenseDetailViewModel(undefined, createDetailRepository(findById)),
      { wrapper: createWrapper() },
    );

    expect(missing.result.current.status).toBe('invalid');
    expect(findById).not.toHaveBeenCalled();
  });
});
