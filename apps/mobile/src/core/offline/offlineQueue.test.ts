import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CreateExpenseInput } from '@expenseapp/shared';
import { ApiError } from '@/core/api/httpClient';
import { OFFLINE_IDEMPOTENCY_CONFLICT_MESSAGE } from '@/features/expenses/models/create-expense-errors';
import { deleteQueuedReceipt } from './offlineReceiptFile';
import {
  discardOfflineQueueItem,
  drainOfflineQueue,
  enqueueCreateExpense,
  OFFLINE_QUEUE_CORRUPT_BACKUP_KEY,
  OFFLINE_QUEUE_STORAGE_KEY,
  readOfflineQueue,
  recoverInterruptedSync,
  retryFailedOfflineItem,
  subscribeOfflineQueue,
  updateOfflineQueueItem,
  type NewOfflineQueueItem,
} from './offlineQueue';

jest.mock('./offlineReceiptFile', () => ({
  copyReceiptForQueue: jest.fn(),
  deleteQueuedReceipt: jest.fn(),
}));

const USER_A = '44444444-4444-4444-8444-444444444444';
const USER_B = '77777777-7777-4777-8777-777777777777';
const ITEM_A = '11111111-1111-4111-8111-111111111111';
const ITEM_B = '22222222-2222-4222-8222-222222222222';
const ITEM_C = '33333333-3333-4333-8333-333333333333';
const COST_CENTER = '66666666-6666-4666-8666-666666666666';
const RECEIPT_URL = 'http://localhost:3333/uploads/receipts/comprovante.jpg';

function draft(title = 'Almoço com cliente') {
  return {
    costCenterId: COST_CENTER,
    title,
    description: null,
    amountCents: 8550,
    category: 'FOOD' as const,
    expenseDate: '2026-12-17T12:00:00.000Z',
  };
}

function newItem(
  overrides: Partial<NewOfflineQueueItem> = {},
): NewOfflineQueueItem {
  return {
    id: ITEM_A,
    userId: USER_A,
    idempotencyKey: 'key-1',
    receipt: {
      uri: 'file:///documents/offline-receipts/a.jpg',
      name: 'comprovante.jpg',
      mimeType: 'image/jpeg',
    },
    draft: draft(),
    ...overrides,
  };
}

function drainDeps(
  overrides: {
    uploadReceipt?: jest.Mock;
    createExpense?: jest.Mock;
    deleteReceipt?: jest.Mock;
  } = {},
) {
  return {
    userId: USER_A,
    isStillOnline: () => true,
    isStillCurrentUser: () => true,
    uploadReceipt:
      overrides.uploadReceipt ??
      jest.fn(async () => ({ receiptUrl: RECEIPT_URL })),
    createExpense:
      overrides.createExpense ?? jest.fn(async () => ({ id: ITEM_C })),
    deleteReceipt: overrides.deleteReceipt ?? jest.fn(),
  };
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('offlineQueue', () => {
  it('persiste o enqueue e avisa os inscritos', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeOfflineQueue(listener);

    const saved = await enqueueCreateExpense(newItem());

    expect(saved.status).toBe('pending');
    expect(saved.type).toBe('CREATE_EXPENSE');
    await expect(readOfflineQueue()).resolves.toEqual([saved]);
    const raw = await AsyncStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    expect(JSON.parse(raw ?? '[]')).toHaveLength(1);
    expect(listener).toHaveBeenCalledWith('enqueue');
    unsubscribe();
  });

  it('serializa enqueues concorrentes sem perder item', async () => {
    await Promise.all([
      enqueueCreateExpense(newItem({ id: ITEM_A, idempotencyKey: 'key-a' })),
      enqueueCreateExpense(
        newItem({
          id: ITEM_B,
          idempotencyKey: 'key-b',
          draft: draft('Táxi'),
        }),
      ),
    ]);

    const queue = await readOfflineQueue();
    expect(queue.map((item) => item.id).sort()).toEqual(
      [ITEM_A, ITEM_B].sort(),
    );
  });

  it('JSON corrompido não apaga a fila sem sinalizar', async () => {
    const errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    await AsyncStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, '{');

    await expect(readOfflineQueue()).resolves.toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(OFFLINE_QUEUE_CORRUPT_BACKUP_KEY),
      expect.anything(),
    );
    await expect(AsyncStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY)).resolves.toBe(
      '[]',
    );
    await expect(
      AsyncStorage.getItem(OFFLINE_QUEUE_CORRUPT_BACKUP_KEY),
    ).resolves.toBe('{');
    errorSpy.mockRestore();
  });

  it('JSON "{" recupera a fila vazia e preserva o raw no backup', async () => {
    const errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    await AsyncStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, '{');

    await expect(readOfflineQueue()).resolves.toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(OFFLINE_QUEUE_CORRUPT_BACKUP_KEY),
      expect.anything(),
    );
    await expect(
      AsyncStorage.getItem(OFFLINE_QUEUE_CORRUPT_BACKUP_KEY),
    ).resolves.toBe('{');
    await expect(AsyncStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY)).resolves.toBe(
      '[]',
    );

    const saved = await enqueueCreateExpense(newItem());
    await expect(readOfflineQueue()).resolves.toEqual([saved]);
    errorSpy.mockRestore();
  });

  it('payload JSON que não é array recupera a fila vazia e preserva o raw no backup', async () => {
    const errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    await AsyncStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, '{}');

    await expect(readOfflineQueue()).resolves.toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(OFFLINE_QUEUE_CORRUPT_BACKUP_KEY),
      expect.anything(),
    );
    await expect(AsyncStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY)).resolves.toBe(
      '[]',
    );
    await expect(
      AsyncStorage.getItem(OFFLINE_QUEUE_CORRUPT_BACKUP_KEY),
    ).resolves.toBe('{}');
    errorSpy.mockRestore();
  });

  it('enqueue após recuperar JSON ilegível persiste a nova fila', async () => {
    const errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    await AsyncStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, '{');

    await expect(readOfflineQueue()).resolves.toEqual([]);
    const saved = await enqueueCreateExpense(newItem());

    await expect(readOfflineQueue()).resolves.toEqual([saved]);
    await expect(
      AsyncStorage.getItem(OFFLINE_QUEUE_CORRUPT_BACKUP_KEY),
    ).resolves.toBe('{');
    errorSpy.mockRestore();
  });

  it('se o backup falhar, a chave original permanece e a leitura rejeita', async () => {
    const errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    await AsyncStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, '{');
    jest
      .mocked(AsyncStorage.setItem)
      .mockRejectedValueOnce(new Error('backup indisponível'));

    await expect(readOfflineQueue()).rejects.toThrow();
    await expect(AsyncStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY)).resolves.toBe(
      '{',
    );
    await expect(
      AsyncStorage.getItem(OFFLINE_QUEUE_CORRUPT_BACKUP_KEY),
    ).resolves.toBeNull();
    errorSpy.mockRestore();
  });

  it('duas leituras seguidas com o mesmo raw ilegível não criam segunda chave de backup', async () => {
    const errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    await AsyncStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, '{');

    await expect(readOfflineQueue()).resolves.toEqual([]);
    await expect(readOfflineQueue()).resolves.toEqual([]);
    await AsyncStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, '{');
    await expect(readOfflineQueue()).resolves.toEqual([]);

    const keys = await AsyncStorage.getAllKeys();
    expect(
      keys.filter((key) => key.startsWith('expenseapp.offline-queue.corrupt')),
    ).toEqual([OFFLINE_QUEUE_CORRUPT_BACKUP_KEY]);
    await expect(
      AsyncStorage.getItem(OFFLINE_QUEUE_CORRUPT_BACKUP_KEY),
    ).resolves.toBe('{');
    errorSpy.mockRestore();
  });

  it('mantém o item válido, avisa e apaga o comprovante do inválido', async () => {
    const warnSpy = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    await enqueueCreateExpense(newItem());
    const [valid] = await readOfflineQueue();
    const invalidUri = 'file:///documents/offline-receipts/orphan.jpg';
    await AsyncStorage.setItem(
      OFFLINE_QUEUE_STORAGE_KEY,
      JSON.stringify([
        valid,
        {
          id: 'nao-e-uuid',
          receipt: {
            uri: invalidUri,
            name: 'orfao.jpg',
            mimeType: 'image/jpeg',
          },
        },
      ]),
    );

    await expect(readOfflineQueue()).resolves.toEqual([valid]);
    expect(warnSpy).toHaveBeenCalled();
    expect(deleteQueuedReceipt).toHaveBeenCalledWith(invalidUri);
    await expect(AsyncStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY)).resolves.toBe(
      JSON.stringify([valid]),
    );
    warnSpy.mockRestore();
  });

  it('recoverInterruptedSync devolve syncing para pending', async () => {
    await enqueueCreateExpense(newItem());
    const [item] = await readOfflineQueue();
    await AsyncStorage.setItem(
      OFFLINE_QUEUE_STORAGE_KEY,
      JSON.stringify([{ ...item, status: 'syncing' }]),
    );

    await recoverInterruptedSync();

    await expect(readOfflineQueue()).resolves.toEqual([
      expect.objectContaining({ id: ITEM_A, status: 'pending' }),
    ]);
  });

  it('não drena despesa de outro usuário', async () => {
    await enqueueCreateExpense(newItem({ id: ITEM_A, userId: USER_B }));
    await enqueueCreateExpense(
      newItem({ id: ITEM_B, userId: USER_A, idempotencyKey: 'key-a' }),
    );
    const deps = drainDeps();

    await expect(drainOfflineQueue(deps)).resolves.toBe('done');

    expect(deps.createExpense).toHaveBeenCalledTimes(1);
    const remaining = await readOfflineQueue();
    expect(remaining.map((item) => item.id)).toEqual([ITEM_A]);
    expect(remaining[0]?.status).toBe('pending');
  });

  it('pula o upload quando o receiptUrl já foi gravado e remove no sucesso', async () => {
    await enqueueCreateExpense(
      newItem({ receiptUrl: RECEIPT_URL, idempotencyKey: 'key-pronta' }),
    );
    const deps = drainDeps();

    await expect(drainOfflineQueue(deps)).resolves.toBe('done');

    expect(deps.uploadReceipt).not.toHaveBeenCalled();
    expect(deps.createExpense).toHaveBeenCalledTimes(1);
    const [input, key] = deps.createExpense.mock.calls[0] as [
      CreateExpenseInput,
      string,
    ];
    expect(key).toBe('key-pronta');
    expect(input.receiptUrl).toBe(RECEIPT_URL);
    expect(input.amountCents).toBe(8550);
    expect(input.expenseDate).toBeInstanceOf(Date);
    expect(deps.deleteReceipt).toHaveBeenCalledWith(
      'file:///documents/offline-receipts/a.jpg',
    );
    await expect(readOfflineQueue()).resolves.toEqual([]);
  });

  it('faz upload, grava o receiptUrl e cria com a mesma chave', async () => {
    await enqueueCreateExpense(newItem({ idempotencyKey: 'key-upload' }));
    const deps = drainDeps();

    await drainOfflineQueue(deps);

    expect(deps.uploadReceipt).toHaveBeenCalledWith({
      uri: 'file:///documents/offline-receipts/a.jpg',
      name: 'comprovante.jpg',
      type: 'image/jpeg',
    });
    expect(deps.createExpense.mock.calls[0]?.[1]).toBe('key-upload');
    expect(deps.createExpense.mock.calls[0]?.[0]).toMatchObject({
      receiptUrl: RECEIPT_URL,
    });
  });

  it('4xx marca failed e segue para o próximo item', async () => {
    await enqueueCreateExpense(
      newItem({ id: ITEM_A, idempotencyKey: 'key-a' }),
    );
    await enqueueCreateExpense(
      newItem({ id: ITEM_B, idempotencyKey: 'key-b', draft: draft('Táxi') }),
    );
    const deps = drainDeps({
      createExpense: jest
        .fn()
        .mockRejectedValueOnce(
          new ApiError(400, 'VALIDATION_ERROR', 'Título inválido'),
        )
        .mockResolvedValueOnce({ id: ITEM_C }),
    });

    await expect(drainOfflineQueue(deps)).resolves.toBe('done');

    const remaining = await readOfflineQueue();
    expect(remaining).toEqual([
      expect.objectContaining({
        id: ITEM_A,
        status: 'failed',
        lastError: 'Título inválido',
      }),
    ]);
    expect(deps.createExpense).toHaveBeenCalledTimes(2);
    expect(deps.deleteReceipt).toHaveBeenCalledTimes(1);
  });

  it('409 de idempotência marca failed definitivo e segue para o próximo item', async () => {
    await enqueueCreateExpense(
      newItem({ id: ITEM_A, idempotencyKey: 'key-conflict' }),
    );
    await enqueueCreateExpense(
      newItem({ id: ITEM_B, idempotencyKey: 'key-b', draft: draft('Táxi') }),
    );
    const listener = jest.fn();
    const unsubscribe = subscribeOfflineQueue(listener);
    const deps = drainDeps({
      createExpense: jest
        .fn()
        .mockRejectedValueOnce(
          new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', 'Chave reutilizada.'),
        )
        .mockResolvedValueOnce({ id: ITEM_C }),
    });

    await expect(drainOfflineQueue(deps)).resolves.toBe('done');

    const remaining = await readOfflineQueue();
    expect(remaining).toEqual([
      expect.objectContaining({
        id: ITEM_A,
        status: 'failed',
        idempotencyConflict: true,
        idempotencyKey: 'key-conflict',
        lastError: OFFLINE_IDEMPOTENCY_CONFLICT_MESSAGE,
      }),
    ]);
    // A chave conflitada foi usada uma única vez; o item seguinte seguiu.
    expect(deps.createExpense).toHaveBeenCalledTimes(2);
    expect(deps.deleteReceipt).toHaveBeenCalledTimes(1);

    // Retry é bloqueado: o item continua failed, sem notificar o drain.
    listener.mockClear();
    await retryFailedOfflineItem(ITEM_A);

    await expect(readOfflineQueue()).resolves.toEqual([
      expect.objectContaining({
        id: ITEM_A,
        status: 'failed',
        idempotencyConflict: true,
        idempotencyKey: 'key-conflict',
      }),
    ]);
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('401 devolve o item para pending e para o loop', async () => {
    await enqueueCreateExpense(newItem({ id: ITEM_A }));
    await enqueueCreateExpense(
      newItem({ id: ITEM_B, idempotencyKey: 'key-b' }),
    );
    const deps = drainDeps({
      createExpense: jest
        .fn()
        .mockRejectedValueOnce(new ApiError(401, 'UNAUTHORIZED', 'Sessão')),
    });

    await expect(drainOfflineQueue(deps)).resolves.toBe('unauthorized');

    const queue = await readOfflineQueue();
    expect(queue.map((item) => item.status)).toEqual(['pending', 'pending']);
    expect(deps.createExpense).toHaveBeenCalledTimes(1);
    expect(deps.deleteReceipt).not.toHaveBeenCalled();
  });

  it('rede devolve o item para pending e não processa o seguinte', async () => {
    await enqueueCreateExpense(
      newItem({ id: ITEM_A, receiptUrl: RECEIPT_URL }),
    );
    await enqueueCreateExpense(
      newItem({ id: ITEM_B, idempotencyKey: 'key-b' }),
    );
    const deps = drainDeps({
      createExpense: jest
        .fn()
        .mockRejectedValueOnce(
          new ApiError(0, 'NETWORK_ERROR', 'Falha de conexão.'),
        ),
    });

    await expect(drainOfflineQueue(deps)).resolves.toBe('paused');

    const queue = await readOfflineQueue();
    expect(queue.map((item) => ({ id: item.id, status: item.status }))).toEqual(
      [
        { id: ITEM_A, status: 'pending' },
        { id: ITEM_B, status: 'pending' },
      ],
    );
    expect(queue[0]?.receiptUrl).toBe(RECEIPT_URL);
    expect(deps.uploadReceipt).not.toHaveBeenCalled();
    expect(deps.createExpense).toHaveBeenCalledTimes(1);
  });

  it('timeout no create devolve o item para pending, preserva o receiptUrl e pausa o loop', async () => {
    await enqueueCreateExpense(
      newItem({ id: ITEM_A, receiptUrl: RECEIPT_URL }),
    );
    await enqueueCreateExpense(
      newItem({ id: ITEM_B, idempotencyKey: 'key-b' }),
    );
    const deps = drainDeps({
      createExpense: jest
        .fn()
        .mockRejectedValueOnce(
          new ApiError(0, 'TIMEOUT', 'A operação demorou demais.'),
        ),
    });

    await expect(drainOfflineQueue(deps)).resolves.toBe('paused');

    const queue = await readOfflineQueue();
    expect(queue.map((item) => ({ id: item.id, status: item.status }))).toEqual(
      [
        { id: ITEM_A, status: 'pending' },
        { id: ITEM_B, status: 'pending' },
      ],
    );
    // O receiptUrl gravado no upload anterior permanece: o retry pula o
    // reenvio do comprovante.
    expect(queue[0]?.receiptUrl).toBe(RECEIPT_URL);
    expect(queue[0]?.lastError).toBeUndefined();
    expect(deps.uploadReceipt).not.toHaveBeenCalled();
    expect(deps.createExpense).toHaveBeenCalledTimes(1);
  });

  it('failed volta para pending e o drain retoma sem novo upload', async () => {
    await enqueueCreateExpense(
      newItem({ receiptUrl: RECEIPT_URL, idempotencyKey: 'key-retry' }),
    );
    await updateOfflineQueueItem(ITEM_A, {
      status: 'failed',
      lastError: 'Título inválido',
    });

    await retryFailedOfflineItem(ITEM_A);

    const queued = await readOfflineQueue();
    expect(queued).toEqual([
      expect.objectContaining({
        id: ITEM_A,
        status: 'pending',
        idempotencyKey: 'key-retry',
        receiptUrl: RECEIPT_URL,
      }),
    ]);
    expect(queued[0]?.lastError).toBeUndefined();

    const deps = drainDeps();
    await expect(drainOfflineQueue(deps)).resolves.toBe('done');
    expect(deps.uploadReceipt).not.toHaveBeenCalled();
    expect(deps.createExpense).toHaveBeenCalledTimes(1);
    expect(deps.createExpense.mock.calls[0]?.[1]).toBe('key-retry');
    await expect(readOfflineQueue()).resolves.toEqual([]);
  });

  it('descarte do item failed remove da fila e apaga o comprovante', async () => {
    await enqueueCreateExpense(newItem({ id: ITEM_A }));
    await enqueueCreateExpense(
      newItem({ id: ITEM_B, idempotencyKey: 'key-b', draft: draft('Táxi') }),
    );
    await updateOfflineQueueItem(ITEM_A, {
      status: 'failed',
      lastError: 'Título inválido',
    });
    const deleteReceipt = jest.fn();

    await discardOfflineQueueItem(ITEM_A, deleteReceipt);

    const remaining = await readOfflineQueue();
    expect(remaining.map((item) => item.id)).toEqual([ITEM_B]);
    expect(deleteReceipt).toHaveBeenCalledTimes(1);
    expect(deleteReceipt).toHaveBeenCalledWith(
      'file:///documents/offline-receipts/a.jpg',
    );
  });

  it('5xx também pausa o drain', async () => {
    await enqueueCreateExpense(newItem({ receiptUrl: RECEIPT_URL }));
    const deps = drainDeps({
      createExpense: jest
        .fn()
        .mockRejectedValueOnce(new ApiError(503, 'HTTP_ERROR', 'indisponível')),
    });

    await expect(drainOfflineQueue(deps)).resolves.toBe('paused');
    await expect(readOfflineQueue()).resolves.toEqual([
      expect.objectContaining({ status: 'pending', receiptUrl: RECEIPT_URL }),
    ]);
  });
});
