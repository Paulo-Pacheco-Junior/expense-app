import AsyncStorage from '@react-native-async-storage/async-storage';
import { createExpenseSchema, expenseCategorySchema } from '@expenseapp/shared';
import type { CreateExpenseInput, ExpenseCategory } from '@expenseapp/shared';
import { z } from 'zod';
import { ApiError } from '@/core/api/httpClient';
import {
  createExpenseErrorMessage,
  isIdempotencyConflictError,
  OFFLINE_IDEMPOTENCY_CONFLICT_MESSAGE,
  receiptUploadErrorMessage,
} from '@/features/expenses/models/create-expense-errors';
import { deleteQueuedReceipt } from './offlineReceiptFile';

/**
 * Fila local de criação de despesa (`MOB-04`).
 *
 * Persistida no AsyncStorage (não no SecureStore: não guarda JWT). O
 * logout não apaga a fila — o drain só processa itens do `userId` da
 * sessão atual. A `Idempotency-Key` nasce no enqueue e é reenviada até
 * o POST concluir; `receiptUrl` só entra depois de um upload bem-sucedido,
 * para o retry não trocar o payload e tomar 409. Um 409 de idempotência
 * marca o item `failed` definitivo: retentar a mesma chave só repetiria
 * o conflito (ou duplicaria a despesa), então ele só sai por descarte.
 */

export const OFFLINE_QUEUE_STORAGE_KEY = 'expenseapp.offline-queue';
export const OFFLINE_QUEUE_CORRUPT_BACKUP_KEY =
  'expenseapp.offline-queue.corrupt';

const OFFLINE_RECEIPT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type OfflineReceiptMimeType =
  (typeof OFFLINE_RECEIPT_MIME_TYPES)[number];

export type OfflineReceiptFile = {
  uri: string;
  name: string;
  mimeType: OfflineReceiptMimeType;
};

export type OfflineExpenseDraft = {
  costCenterId: string;
  title: string;
  description: string | null;
  amountCents: number;
  category: ExpenseCategory;
  /** ISO-8601. O drain passa por `createExpenseSchema`, que faz coerce para `Date`. */
  expenseDate: string;
};

export type OfflineQueueItemStatus = 'pending' | 'syncing' | 'failed';

export type OfflineQueueItem = {
  id: string;
  type: 'CREATE_EXPENSE';
  userId: string;
  createdAt: string;
  idempotencyKey: string;
  receipt: OfflineReceiptFile;
  draft: OfflineExpenseDraft;
  receiptUrl?: string;
  status: OfflineQueueItemStatus;
  lastError?: string;
  /**
   * `true` quando o create falhou com 409 de idempotência: a chave
   * nasceu no enqueue e não pode ser retentada. `retryFailedOfflineItem`
   * ignora o item — ele só sai da fila por descarte (ou recriação).
   */
  idempotencyConflict?: boolean;
};

export type NewOfflineQueueItem = {
  id: string;
  userId: string;
  idempotencyKey: string;
  receipt: OfflineReceiptFile;
  draft: OfflineExpenseDraft;
  receiptUrl?: string;
  createdAt?: string;
};

export type OfflineQueueChange = 'enqueue' | 'update' | 'retry';

const receiptSchema = z.object({
  uri: z.string().min(1),
  name: z.string().min(1),
  mimeType: z.enum(OFFLINE_RECEIPT_MIME_TYPES),
});

const draftSchema = z.object({
  costCenterId: z.uuid(),
  title: z.string().min(1),
  description: z.string().nullable(),
  amountCents: z.number().int().positive(),
  category: expenseCategorySchema,
  expenseDate: z.string().min(1),
});

const itemSchema = z.object({
  id: z.uuid(),
  type: z.literal('CREATE_EXPENSE'),
  userId: z.uuid(),
  createdAt: z.string().min(1),
  idempotencyKey: z.string().min(1).max(255),
  receipt: receiptSchema,
  draft: draftSchema,
  receiptUrl: z.string().min(1).optional(),
  status: z.enum(['pending', 'syncing', 'failed']),
  lastError: z.string().optional(),
  idempotencyConflict: z.boolean().optional(),
});

const listeners = new Set<(reason: OfflineQueueChange) => void>();

let tail: Promise<void> = Promise.resolve();

function exclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function notify(reason: OfflineQueueChange): void {
  for (const listener of listeners) {
    try {
      listener(reason);
    } catch (error) {
      console.warn('Listener da fila offline falhou.', error);
    }
  }
}

function receiptUriFromUnknown(entry: unknown): string | undefined {
  if (!entry || typeof entry !== 'object') {
    return undefined;
  }
  const receipt = (entry as { receipt?: unknown }).receipt;
  if (!receipt || typeof receipt !== 'object') {
    return undefined;
  }
  const uri = (receipt as { uri?: unknown }).uri;
  return typeof uri === 'string' && uri.length > 0 ? uri : undefined;
}

function deleteDiscardedReceipt(uri: string | undefined): void {
  if (!uri) {
    return;
  }
  try {
    deleteQueuedReceipt(uri);
  } catch (error) {
    console.warn(
      'Não foi possível apagar o comprovante da fila offline.',
      error,
    );
  }
}

function parseQueue(raw: string | null): {
  items: OfflineQueueItem[];
  droppedInvalid: boolean;
} {
  if (!raw) {
    return { items: [], droppedInvalid: false };
  }
  const json = JSON.parse(raw) as unknown;
  if (!Array.isArray(json)) {
    throw new Error(
      'Fila offline corrompida: o conteúdo persistido não é um array.',
    );
  }
  const items: OfflineQueueItem[] = [];
  let droppedInvalid = false;
  for (const entry of json) {
    const parsed = itemSchema.safeParse(entry);
    if (parsed.success) {
      items.push(parsed.data);
      continue;
    }
    droppedInvalid = true;
    console.warn('Item inválido na fila offline foi descartado.', parsed.error);
    deleteDiscardedReceipt(receiptUriFromUnknown(entry));
  }
  return { items, droppedInvalid };
}

async function recoverUnreadableQueue(
  raw: string,
  error: unknown,
): Promise<OfflineQueueItem[]> {
  try {
    await AsyncStorage.setItem(OFFLINE_QUEUE_CORRUPT_BACKUP_KEY, raw);
  } catch (backupError) {
    console.error(
      'Fila offline corrompida: não foi possível gravar o backup. As pendências não foram apagadas.',
      backupError,
    );
    throw error;
  }
  await writeItems([]);
  console.error(
    `Fila offline corrompida. O conteúdo ilegível foi copiado para ${OFFLINE_QUEUE_CORRUPT_BACKUP_KEY} e a fila operacional voltou a [].`,
    error,
  );
  return [];
}

async function loadItems(): Promise<OfflineQueueItem[]> {
  const raw = await AsyncStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
  let parsed: {
    items: OfflineQueueItem[];
    droppedInvalid: boolean;
  };
  try {
    parsed = parseQueue(raw);
  } catch (error) {
    if (!raw) {
      throw error;
    }
    return recoverUnreadableQueue(raw, error);
  }
  if (parsed.droppedInvalid) {
    await writeItems(parsed.items);
  }
  return parsed.items;
}

async function writeItems(items: OfflineQueueItem[]): Promise<void> {
  await AsyncStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(items));
}

async function commit(
  reason: OfflineQueueChange,
  updater: (items: OfflineQueueItem[]) => OfflineQueueItem[],
): Promise<OfflineQueueItem[]> {
  let changed = false;
  const next = await exclusive(async () => {
    const current = await loadItems();
    const updated = updater(current);
    // Mesma referência: nada mudou. Não persiste nem acorda o drain,
    // para um retry sem efeito não furar a pausa de rede/5xx.
    if (updated === current) {
      return current;
    }
    changed = true;
    await writeItems(updated);
    return updated;
  });
  if (changed) {
    notify(reason);
  }
  return next;
}

export function subscribeOfflineQueue(
  listener: (reason: OfflineQueueChange) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readOfflineQueue(): Promise<OfflineQueueItem[]> {
  return exclusive(loadItems);
}

export async function enqueueCreateExpense(
  input: NewOfflineQueueItem,
): Promise<OfflineQueueItem> {
  const item = itemSchema.parse({
    ...input,
    type: 'CREATE_EXPENSE',
    createdAt: input.createdAt ?? new Date().toISOString(),
    status: 'pending',
  });
  await commit('enqueue', (items) => [...items, item]);
  return item;
}

export type OfflineQueueItemPatch = {
  status?: OfflineQueueItemStatus;
  receiptUrl?: string;
  /** `null` remove a mensagem anterior. */
  lastError?: string | null;
  /** Marca falha por 409 de idempotência (não há como desmarcar). */
  idempotencyConflict?: boolean;
};

export async function updateOfflineQueueItem(
  id: string,
  patch: OfflineQueueItemPatch,
): Promise<void> {
  await commit('update', (items) =>
    items.map((item) => {
      if (item.id !== id) {
        return item;
      }
      const next: OfflineQueueItem = {
        ...item,
        ...patch,
        lastError: item.lastError,
      };
      if (patch.status !== undefined) {
        next.status = patch.status;
      }
      if (patch.receiptUrl !== undefined) {
        next.receiptUrl = patch.receiptUrl;
      }
      if (patch.idempotencyConflict !== undefined) {
        next.idempotencyConflict = patch.idempotencyConflict;
      }
      if (patch.lastError === null) {
        delete next.lastError;
      } else if (patch.lastError !== undefined) {
        next.lastError = patch.lastError;
      }
      return next;
    }),
  );
}

export async function removeOfflineQueueItem(id: string): Promise<void> {
  await commit('update', (items) => items.filter((item) => item.id !== id));
}

/**
 * Devolve um item `failed` para `pending` e avisa o drain (`retry`).
 * Chave, rascunho e `receiptUrl` permanecem. Itens que não estão
 * `failed` não são alterados nem notificam. Itens `failed` por 409 de
 * idempotência (`idempotencyConflict`) também não: retentar a mesma
 * chave só repetiria o conflito — o caminho é descartar e recriar.
 */
export async function retryFailedOfflineItem(id: string): Promise<void> {
  await commit('retry', (items) => {
    const index = items.findIndex(
      (item) =>
        item.id === id && item.status === 'failed' && !item.idempotencyConflict,
    );
    if (index === -1) {
      return items;
    }
    return items.map((item, itemIndex) => {
      if (itemIndex !== index) {
        return item;
      }
      const next: OfflineQueueItem = { ...item, status: 'pending' };
      delete next.lastError;
      return next;
    });
  });
}

/**
 * Remove um item `failed` e apaga o comprovante local. O caller injeta
 * `deleteReceipt` para o módulo da fila não depender do filesystem.
 */
export async function discardOfflineQueueItem(
  id: string,
  deleteReceipt: (uri: string) => void,
): Promise<void> {
  let receiptUri: string | undefined;
  await commit('update', (items) => {
    const item = items.find(
      (entry) => entry.id === id && entry.status === 'failed',
    );
    if (!item) {
      return items;
    }
    receiptUri = item.receipt.uri;
    return items.filter((entry) => entry.id !== id);
  });
  if (!receiptUri) {
    return;
  }
  try {
    deleteReceipt(receiptUri);
  } catch (error) {
    console.warn(
      'Não foi possível apagar o comprovante da fila offline.',
      error,
    );
  }
}

/**
 * Itens que ficaram `syncing` porque o app fechou no meio do drain voltam
 * para `pending`. Não roda a cada leitura: durante o drain o status
 * `syncing` precisa permanecer.
 */
export async function recoverInterruptedSync(): Promise<void> {
  await commit('update', (items) =>
    items.map((item) =>
      item.status === 'syncing' ? { ...item, status: 'pending' } : item,
    ),
  );
}

export type DrainStopReason = 'done' | 'paused' | 'unauthorized';

export type DrainOfflineQueueDeps = {
  userId: string;
  isStillOnline: () => boolean;
  isStillCurrentUser: () => boolean;
  uploadReceipt: (file: {
    uri: string;
    name: string;
    type: OfflineReceiptMimeType;
  }) => Promise<{ receiptUrl: string }>;
  createExpense: (
    input: CreateExpenseInput,
    idempotencyKey: string,
  ) => Promise<{ id: string }>;
  deleteReceipt: (uri: string) => void;
  onItemSynced?: (expenseId: string) => void;
};

function isRetryableDrainError(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }
  return error.status === 0 || error.status >= 500;
}

function failureMessage(error: unknown, receiptSent: boolean): string {
  if (error instanceof ApiError) {
    return receiptSent
      ? createExpenseErrorMessage(error, true)
      : receiptUploadErrorMessage(error);
  }
  return 'Não foi possível sincronizar a despesa.';
}

async function parkPending(id: string): Promise<void> {
  await updateOfflineQueueItem(id, { status: 'pending', lastError: null });
}

/**
 * Drena a fila do usuário em ordem FIFO, um item por vez.
 *
 * - Com `receiptUrl`, pula o upload e repete a mesma chave.
 * - Rede, timeout e 5xx devolvem o item a `pending` e param o loop.
 * - 401 para o loop e mantém o item (a sessão é limpa pelo httpClient).
 * - 409 de idempotência marca `failed` definitivo com
 *   `idempotencyConflict`: a chave nasceu no enqueue e não volta ao
 *   retry; o loop segue para o próximo item.
 * - Outros 4xx marcam `failed` com `lastError` e seguem para o próximo,
 *   para um comprovante inválido não bloquear o restante da fila.
 */
export async function drainOfflineQueue(
  deps: DrainOfflineQueueDeps,
): Promise<DrainStopReason> {
  while (deps.isStillOnline() && deps.isStillCurrentUser()) {
    const items = await readOfflineQueue();
    const next = items.find(
      (item) => item.userId === deps.userId && item.status === 'pending',
    );
    if (!next) {
      return 'done';
    }

    await updateOfflineQueueItem(next.id, {
      status: 'syncing',
      lastError: null,
    });

    let receiptUrl = next.receiptUrl;
    try {
      if (!receiptUrl) {
        const uploaded = await deps.uploadReceipt({
          uri: next.receipt.uri,
          name: next.receipt.name,
          type: next.receipt.mimeType,
        });
        receiptUrl = uploaded.receiptUrl;
        await updateOfflineQueueItem(next.id, {
          receiptUrl,
          status: 'syncing',
        });
      }

      if (!deps.isStillCurrentUser() || !deps.isStillOnline()) {
        await parkPending(next.id);
        return 'paused';
      }

      const input = createExpenseSchema.parse({
        ...next.draft,
        receiptUrl,
      });
      const expense = await deps.createExpense(input, next.idempotencyKey);

      await removeOfflineQueueItem(next.id);
      try {
        deps.deleteReceipt(next.receipt.uri);
      } catch (error) {
        console.warn(
          'Despesa sincronizada, mas o comprovante local não foi apagado.',
          error,
        );
      }
      deps.onItemSynced?.(expense.id);
    } catch (error) {
      if (!deps.isStillCurrentUser()) {
        await parkPending(next.id);
        return 'paused';
      }
      if (error instanceof ApiError && error.status === 401) {
        await parkPending(next.id);
        return 'unauthorized';
      }
      if (isRetryableDrainError(error)) {
        await parkPending(next.id);
        return 'paused';
      }
      if (isIdempotencyConflictError(error)) {
        // A mesma chave já foi rejeitada pelo servidor: retentá-la é
        // retry cego (e regenerá-la duplicaria a despesa). O item fica
        // `failed` definitivo, orientado ao descarte/recriação.
        await updateOfflineQueueItem(next.id, {
          status: 'failed',
          lastError: OFFLINE_IDEMPOTENCY_CONFLICT_MESSAGE,
          idempotencyConflict: true,
        });
        continue;
      }
      await updateOfflineQueueItem(next.id, {
        status: 'failed',
        lastError: failureMessage(error, Boolean(receiptUrl)),
      });
    }
  }

  return 'paused';
}
