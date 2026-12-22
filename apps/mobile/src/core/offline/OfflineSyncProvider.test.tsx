import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, waitFor } from '@testing-library/react-native';
import { AppState, Text } from 'react-native';
import type { AppStateStatus } from 'react-native';
import { ApiError } from '@/core/api/httpClient';
import * as offlineQueue from './offlineQueue';
import {
  enqueueCreateExpense,
  readOfflineQueue,
  retryFailedOfflineItem,
  updateOfflineQueueItem,
} from './offlineQueue';
import {
  drainRetryDelayMs,
  DRAIN_RETRY_BASE_MS,
  DRAIN_RETRY_MAX_MS,
  OfflineSyncProvider,
  useOfflineSync,
} from './OfflineSyncProvider';

jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({
    status: 'authenticated',
    accessToken: 'token',
    user: {
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Ana Silva',
      email: 'ana@jrsistemas.com.br',
      role: 'EMPLOYEE',
      organization: {
        id: '55555555-5555-4555-8555-555555555555',
        name: 'JrSistemas',
        slug: 'jrsistemas',
      },
    },
    signIn: async () => undefined,
    signOut: async () => undefined,
  }),
}));

describe('OfflineSyncProvider', () => {
  it('drena a fila do usuário autenticado quando a rede está disponível', async () => {
    await enqueueCreateExpense({
      id: '11111111-1111-4111-8111-111111111111',
      userId: '44444444-4444-4444-8444-444444444444',
      idempotencyKey: 'key-provider',
      receipt: {
        uri: 'file:///documents/offline-receipts/a.jpg',
        name: 'comprovante.jpg',
        mimeType: 'image/jpeg',
      },
      draft: {
        costCenterId: '66666666-6666-4666-8666-666666666666',
        title: 'Almoço com cliente',
        description: null,
        amountCents: 8550,
        category: 'FOOD',
        expenseDate: '2026-12-17T12:00:00.000Z',
      },
      receiptUrl: 'http://localhost:3333/uploads/receipts/a.jpg',
    });

    const createExpense = jest.fn(async (_input: unknown, key: string) => {
      void key;
      return { id: '22222222-2222-4222-8222-222222222222' };
    });
    const uploadReceipt = jest.fn();
    const deleteReceipt = jest.fn();

    await render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <OfflineSyncProvider
          createExpense={createExpense as never}
          deleteReceipt={deleteReceipt}
          uploadReceipt={uploadReceipt as never}
        >
          <Text>lista</Text>
        </OfflineSyncProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(createExpense).toHaveBeenCalledTimes(1);
    });
    expect(uploadReceipt).not.toHaveBeenCalled();
    expect(createExpense.mock.calls[0]?.[1]).toBe('key-provider');
    expect(deleteReceipt).toHaveBeenCalledWith(
      'file:///documents/offline-receipts/a.jpg',
    );
  });

  it('ignora item failed na montagem e drena depois do retry', async () => {
    const itemId = '11111111-1111-4111-8111-111111111111';
    const receiptUri = 'file:///documents/offline-receipts/a.jpg';
    await enqueueCreateExpense({
      id: itemId,
      userId: '44444444-4444-4444-8444-444444444444',
      idempotencyKey: 'key-retry',
      receipt: {
        uri: receiptUri,
        name: 'comprovante.jpg',
        mimeType: 'image/jpeg',
      },
      draft: {
        costCenterId: '66666666-6666-4666-8666-666666666666',
        title: 'Almoço com cliente',
        description: null,
        amountCents: 8550,
        category: 'FOOD',
        expenseDate: '2026-12-17T12:00:00.000Z',
      },
      receiptUrl: 'http://localhost:3333/uploads/receipts/a.jpg',
    });
    await updateOfflineQueueItem(itemId, {
      status: 'failed',
      lastError: 'Título inválido',
    });

    const createExpense = jest.fn(async (_input: unknown, key: string) => {
      void key;
      return { id: '22222222-2222-4222-8222-222222222222' };
    });
    const uploadReceipt = jest.fn();
    const deleteReceipt = jest.fn();

    await render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <OfflineSyncProvider
          createExpense={createExpense as never}
          deleteReceipt={deleteReceipt}
          uploadReceipt={uploadReceipt as never}
        >
          <Text>lista</Text>
        </OfflineSyncProvider>
      </QueryClientProvider>,
    );

    // O drain da montagem só usa microtasks. Depois delas o item
    // continua `failed` e o create não rodou.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(createExpense).not.toHaveBeenCalled();
    await expect(readOfflineQueue()).resolves.toEqual([
      expect.objectContaining({ id: itemId, status: 'failed' }),
    ]);

    await retryFailedOfflineItem(itemId);

    await waitFor(() => {
      expect(createExpense).toHaveBeenCalledTimes(1);
    });
    expect(uploadReceipt).not.toHaveBeenCalled();
    expect(createExpense.mock.calls[0]?.[1]).toBe('key-retry');
    expect(deleteReceipt).toHaveBeenCalledWith(receiptUri);
  });

  it('redrena item pausado por 5xx em foreground quando a API volta', async () => {
    const itemId = '11111111-1111-4111-8111-111111111111';
    const receiptUri = 'file:///documents/offline-receipts/a.jpg';
    await enqueueCreateExpense({
      id: itemId,
      userId: '44444444-4444-4444-8444-444444444444',
      idempotencyKey: 'key-backoff',
      receipt: {
        uri: receiptUri,
        name: 'comprovante.jpg',
        mimeType: 'image/jpeg',
      },
      draft: {
        costCenterId: '66666666-6666-4666-8666-666666666666',
        title: 'Almoço com cliente',
        description: null,
        amountCents: 8550,
        category: 'FOOD',
        expenseDate: '2026-12-17T12:00:00.000Z',
      },
      receiptUrl: 'http://localhost:3333/uploads/receipts/a.jpg',
    });

    const createExpense = jest
      .fn()
      .mockRejectedValueOnce(new ApiError(500, 'HTTP_ERROR', 'erro interno'))
      .mockResolvedValue({ id: '22222222-2222-4222-8222-222222222222' });
    const uploadReceipt = jest.fn();
    const deleteReceipt = jest.fn();

    const screen = await render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <OfflineSyncProvider
          createExpense={createExpense as never}
          deleteReceipt={deleteReceipt}
          uploadReceipt={uploadReceipt as never}
        >
          <Text>lista</Text>
        </OfflineSyncProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(createExpense).toHaveBeenCalledTimes(1);
    });
    await expect(readOfflineQueue()).resolves.toEqual([
      expect.objectContaining({ id: itemId, status: 'pending' }),
    ]);

    // Sem AppState e sem toque: o backoff retenta e conclui.
    await waitFor(
      () => {
        expect(createExpense).toHaveBeenCalledTimes(2);
      },
      { timeout: 5_000 },
    );
    expect(createExpense.mock.calls[1]?.[1]).toBe('key-backoff');
    expect(deleteReceipt).toHaveBeenCalledWith(receiptUri);
    await expect(readOfflineQueue()).resolves.toEqual([]);
    screen.unmount();
  });

  it('drena mesmo com isInternetReachable false se isConnected for true', async () => {
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce({
      isConnected: true,
      isInternetReachable: false,
      type: 'wifi',
    } as Awaited<ReturnType<typeof NetInfo.fetch>>);

    await enqueueCreateExpense({
      id: '11111111-1111-4111-8111-111111111111',
      userId: '44444444-4444-4444-8444-444444444444',
      idempotencyKey: 'key-reachable',
      receipt: {
        uri: 'file:///documents/offline-receipts/a.jpg',
        name: 'comprovante.jpg',
        mimeType: 'image/jpeg',
      },
      draft: {
        costCenterId: '66666666-6666-4666-8666-666666666666',
        title: 'Almoço com cliente',
        description: null,
        amountCents: 8550,
        category: 'FOOD',
        expenseDate: '2026-12-17T12:00:00.000Z',
      },
      receiptUrl: 'http://localhost:3333/uploads/receipts/a.jpg',
    });

    const createExpense = jest.fn(async (_input: unknown, key: string) => {
      void key;
      return { id: '22222222-2222-4222-8222-222222222222' };
    });

    await render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <OfflineSyncProvider
          createExpense={createExpense as never}
          deleteReceipt={jest.fn()}
          uploadReceipt={jest.fn() as never}
        >
          <Text>lista</Text>
        </OfflineSyncProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(createExpense).toHaveBeenCalledTimes(1);
    });
    expect(createExpense.mock.calls[0]?.[1]).toBe('key-reachable');
  });

  it('não drena quando isConnected é false', async () => {
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce({
      isConnected: false,
      isInternetReachable: false,
      type: 'none',
    } as Awaited<ReturnType<typeof NetInfo.fetch>>);

    const itemId = '11111111-1111-4111-8111-111111111111';
    await enqueueCreateExpense({
      id: itemId,
      userId: '44444444-4444-4444-8444-444444444444',
      idempotencyKey: 'key-offline',
      receipt: {
        uri: 'file:///documents/offline-receipts/a.jpg',
        name: 'comprovante.jpg',
        mimeType: 'image/jpeg',
      },
      draft: {
        costCenterId: '66666666-6666-4666-8666-666666666666',
        title: 'Almoço com cliente',
        description: null,
        amountCents: 8550,
        category: 'FOOD',
        expenseDate: '2026-12-17T12:00:00.000Z',
      },
      receiptUrl: 'http://localhost:3333/uploads/receipts/a.jpg',
    });

    const createExpense = jest.fn(async () => ({
      id: '22222222-2222-4222-8222-222222222222',
    }));

    await render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <OfflineSyncProvider
          createExpense={createExpense as never}
          deleteReceipt={jest.fn()}
          uploadReceipt={jest.fn() as never}
        >
          <Text>lista</Text>
        </OfflineSyncProvider>
      </QueryClientProvider>,
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(createExpense).not.toHaveBeenCalled();
    await expect(readOfflineQueue()).resolves.toEqual([
      expect.objectContaining({ id: itemId, status: 'pending' }),
    ]);
  });

  it('não fica preso se o drain rejeitar uma vez e volta a drenar', async () => {
    const itemId = '11111111-1111-4111-8111-111111111111';
    const receiptUri = 'file:///documents/offline-receipts/a.jpg';
    await enqueueCreateExpense({
      id: itemId,
      userId: '44444444-4444-4444-8444-444444444444',
      idempotencyKey: 'key-drain-fail',
      receipt: {
        uri: receiptUri,
        name: 'comprovante.jpg',
        mimeType: 'image/jpeg',
      },
      draft: {
        costCenterId: '66666666-6666-4666-8666-666666666666',
        title: 'Almoço com cliente',
        description: null,
        amountCents: 8550,
        category: 'FOOD',
        expenseDate: '2026-12-17T12:00:00.000Z',
      },
      receiptUrl: 'http://localhost:3333/uploads/receipts/a.jpg',
    });

    const warnSpy = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    const drainSpy = jest
      .spyOn(offlineQueue, 'drainOfflineQueue')
      .mockRejectedValueOnce(new Error('persistência'));
    const createExpense = jest.fn(async (_input: unknown, key: string) => {
      void key;
      return { id: '22222222-2222-4222-8222-222222222222' };
    });
    const deleteReceipt = jest.fn();

    function SyncProbe() {
      const { isSyncing } = useOfflineSync();
      return <Text>{isSyncing ? 'syncing' : 'idle'}</Text>;
    }

    const screen = await render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <OfflineSyncProvider
          createExpense={createExpense as never}
          deleteReceipt={deleteReceipt}
          uploadReceipt={jest.fn() as never}
        >
          <SyncProbe />
        </OfflineSyncProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(drainSpy).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByText('idle')).toBeOnTheScreen();
    });
    expect(warnSpy).toHaveBeenCalled();

    await waitFor(
      () => {
        expect(createExpense).toHaveBeenCalledTimes(1);
      },
      { timeout: 5_000 },
    );
    expect(createExpense.mock.calls[0]?.[1]).toBe('key-drain-fail');
    expect(deleteReceipt).toHaveBeenCalledWith(receiptUri);
    await expect(readOfflineQueue()).resolves.toEqual([]);
    screen.unmount();
    drainSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('redrena item pausado por 5xx quando o app volta ao foreground', async () => {
    const itemId = '11111111-1111-4111-8111-111111111111';
    const receiptUri = 'file:///documents/offline-receipts/a.jpg';
    await enqueueCreateExpense({
      id: itemId,
      userId: '44444444-4444-4444-8444-444444444444',
      idempotencyKey: 'key-foreground',
      receipt: {
        uri: receiptUri,
        name: 'comprovante.jpg',
        mimeType: 'image/jpeg',
      },
      draft: {
        costCenterId: '66666666-6666-4666-8666-666666666666',
        title: 'Almoço com cliente',
        description: null,
        amountCents: 8550,
        category: 'FOOD',
        expenseDate: '2026-12-17T12:00:00.000Z',
      },
      receiptUrl: 'http://localhost:3333/uploads/receipts/a.jpg',
    });

    const appStateListeners: Array<(state: AppStateStatus) => void> = [];
    const addAppStateSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type, listener) => {
        appStateListeners.push(listener);
        return { remove: jest.fn() };
      });

    try {
      // 5xx pausa o drain: o item volta a `pending`.
      const createExpense = jest
        .fn()
        .mockRejectedValueOnce(new ApiError(500, 'HTTP_ERROR', 'erro interno'))
        .mockResolvedValue({ id: '22222222-2222-4222-8222-222222222222' });
      const uploadReceipt = jest.fn();
      const deleteReceipt = jest.fn();

      const screen = await render(
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <OfflineSyncProvider
            createExpense={createExpense as never}
            deleteReceipt={deleteReceipt}
            uploadReceipt={uploadReceipt as never}
          >
            <Text>lista</Text>
          </OfflineSyncProvider>
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(createExpense).toHaveBeenCalledTimes(1);
      });
      await expect(readOfflineQueue()).resolves.toEqual([
        expect.objectContaining({ id: itemId, status: 'pending' }),
      ]);
      expect(appStateListeners).toHaveLength(1);

      // Flush do pós-drain (reload do snapshot) antes do foreground.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      // API de volta e app retornando ao foreground: drain refeito.
      await act(async () => {
        appStateListeners.forEach((listener) => {
          listener('active');
        });
      });

      await waitFor(() => {
        expect(createExpense).toHaveBeenCalledTimes(2);
      });
      expect(createExpense.mock.calls[1]?.[1]).toBe('key-foreground');
      expect(deleteReceipt).toHaveBeenCalledWith(receiptUri);
      await expect(readOfflineQueue()).resolves.toEqual([]);
      expect(screen.getByText('lista')).toBeOnTheScreen();
    } finally {
      addAppStateSpy.mockRestore();
    }
  });
});

describe('drainRetryDelayMs', () => {
  it('cresce em backoff e respeita o teto', () => {
    expect(drainRetryDelayMs(0)).toBe(DRAIN_RETRY_BASE_MS);
    expect(drainRetryDelayMs(1)).toBe(DRAIN_RETRY_BASE_MS * 2);
    expect(drainRetryDelayMs(10)).toBe(DRAIN_RETRY_MAX_MS);
  });
});
