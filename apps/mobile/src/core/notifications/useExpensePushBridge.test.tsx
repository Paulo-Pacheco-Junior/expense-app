import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { expenseQueryKeys } from '@/features/expenses/models/expense-query-keys';
import { useExpensePushBridge } from './useExpensePushBridge';

const EXPENSE_ID = '11111111-1111-4111-8111-111111111111';

const mockRouter = { push: jest.fn() };
const mockAuth = {
  status: 'authenticated' as 'authenticated' | 'hydrating' | 'unauthenticated',
};
const mockPushListeners = {
  received: null as
    | ((notification: {
        request: { identifier: string; content: { data?: unknown } };
      }) => void)
    | null,
  response: null as
    | ((response: {
        notification: {
          request: { identifier: string; content: { data?: unknown } };
        };
      }) => void)
    | null,
  last: null as {
    notification: {
      request: { identifier: string; content: { data?: unknown } };
    };
  } | null,
};

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
}));

jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({
    status: mockAuth.status,
    accessToken: mockAuth.status === 'authenticated' ? 'token' : null,
    user:
      mockAuth.status === 'authenticated'
        ? { id: '44444444-4444-4444-8444-444444444444' }
        : null,
    signIn: async () => undefined,
    signOut: async () => undefined,
  }),
}));

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: jest.fn(
    (listener: typeof mockPushListeners.received) => {
      mockPushListeners.received = listener;
      return { remove: jest.fn() };
    },
  ),
  addNotificationResponseReceivedListener: jest.fn(
    (listener: typeof mockPushListeners.response) => {
      mockPushListeners.response = listener;
      return { remove: jest.fn() };
    },
  ),
  getLastNotificationResponseAsync: jest.fn(async () => mockPushListeners.last),
  clearLastNotificationResponse: jest.fn(),
}));

async function renderBridge() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const utils = await renderHook(() => useExpensePushBridge(), {
    wrapper: ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  return { ...utils, invalidate };
}

beforeEach(() => {
  mockAuth.status = 'authenticated';
  mockPushListeners.received = null;
  mockPushListeners.response = null;
  mockPushListeners.last = null;
  mockRouter.push.mockReset();
});

describe('useExpensePushBridge', () => {
  it('invalida listas e detalhe ao receber push em foreground', async () => {
    const { invalidate } = await renderBridge();

    await act(async () => {
      mockPushListeners.received?.({
        request: {
          identifier: 'fg',
          content: { data: { expenseId: EXPENSE_ID } },
        },
      });
    });

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: expenseQueryKeys.lists(),
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: expenseQueryKeys.detail(EXPENSE_ID),
    });
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('abre o detalhe quando o toque traz um expenseId válido', async () => {
    await renderBridge();

    await act(async () => {
      mockPushListeners.response?.({
        notification: {
          request: {
            identifier: 'tap',
            content: { data: { expenseId: EXPENSE_ID } },
          },
        },
      });
    });

    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/expenses/[id]',
      params: { id: EXPENSE_ID },
    });
  });

  it('abre a lista quando o toque não traz expenseId', async () => {
    await renderBridge();

    await act(async () => {
      mockPushListeners.response?.({
        notification: {
          request: { identifier: 'tap', content: { data: {} } },
        },
      });
    });

    expect(mockRouter.push).toHaveBeenCalledWith('/');
  });

  it('não navega sem sessão e retoma depois da autenticação', async () => {
    mockAuth.status = 'hydrating';
    const { rerender } = await renderBridge();

    await act(async () => {
      mockPushListeners.response?.({
        notification: {
          request: {
            identifier: 'tap',
            content: { data: { expenseId: EXPENSE_ID } },
          },
        },
      });
    });
    expect(mockRouter.push).not.toHaveBeenCalled();

    mockAuth.status = 'authenticated';
    await act(async () => {
      rerender(undefined);
    });

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith({
        pathname: '/expenses/[id]',
        params: { id: EXPENSE_ID },
      });
    });
  });

  it('push sem sessão é descartado e login posterior não navega', async () => {
    mockAuth.status = 'unauthenticated';
    const { rerender } = await renderBridge();

    await act(async () => {
      mockPushListeners.response?.({
        notification: {
          request: {
            identifier: 'tap-sem-sessao',
            content: { data: { expenseId: EXPENSE_ID } },
          },
        },
      });
    });
    expect(mockRouter.push).not.toHaveBeenCalled();

    // Login de qualquer usuário depois: o toque antigo não navega.
    mockAuth.status = 'authenticated';
    await act(async () => {
      rerender(undefined);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('push durante hidratação que termina sem sessão não navega no login', async () => {
    mockAuth.status = 'hydrating';
    const { rerender } = await renderBridge();

    await act(async () => {
      mockPushListeners.response?.({
        notification: {
          request: {
            identifier: 'tap-hidratando',
            content: { data: { expenseId: EXPENSE_ID } },
          },
        },
      });
    });
    expect(mockRouter.push).not.toHaveBeenCalled();

    // A hidratação terminou sem sessão: a pendência morre aqui.
    mockAuth.status = 'unauthenticated';
    await act(async () => {
      rerender(undefined);
    });
    expect(mockRouter.push).not.toHaveBeenCalled();

    mockAuth.status = 'authenticated';
    await act(async () => {
      rerender(undefined);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('abre o detalhe a partir da última notificação no cold start', async () => {
    mockPushListeners.last = {
      notification: {
        request: {
          identifier: 'cold',
          content: { data: { expenseId: EXPENSE_ID } },
        },
      },
    };

    await renderBridge();

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith({
        pathname: '/expenses/[id]',
        params: { id: EXPENSE_ID },
      });
    });
  });
});
