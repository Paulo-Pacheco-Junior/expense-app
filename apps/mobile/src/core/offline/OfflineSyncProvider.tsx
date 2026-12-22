import { useQueryClient } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import type { PropsWithChildren } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { expenseQueryKeys } from '@/features/expenses/models/expense-query-keys';
import { expenseRepository } from '@/features/expenses/repositories/ExpenseRepository';
import { receiptUploadRepository } from '@/features/expenses/repositories/ReceiptUploadRepository';
import { isOfflineNetState } from './connectivity';
import {
  buildOfflineBannerMessages,
  EMPTY_OFFLINE_SYNC,
  type OfflineSyncSnapshot,
} from './offlineBanner';
import {
  drainOfflineQueue,
  readOfflineQueue,
  recoverInterruptedSync,
  subscribeOfflineQueue,
  type DrainStopReason,
  type OfflineQueueItem,
} from './offlineQueue';
import { deleteQueuedReceipt } from './offlineReceiptFile';

export const OfflineSyncContext =
  createContext<OfflineSyncSnapshot>(EMPTY_OFFLINE_SYNC);

export type OfflineSyncHandlers = {
  uploadReceipt?: typeof receiptUploadRepository.uploadReceipt;
  createExpense?: typeof expenseRepository.create;
  deleteReceipt?: (uri: string) => void;
};

/** Primeira retentativa após pausa por rede/timeout/5xx. */
export const DRAIN_RETRY_BASE_MS = 1_000;
/** Teto do backoff para não martelar a API nem entrar em loop apertado. */
export const DRAIN_RETRY_MAX_MS = 30_000;

export function drainRetryDelayMs(attempt: number): number {
  const exponent = Math.max(0, attempt);
  return Math.min(DRAIN_RETRY_BASE_MS * 2 ** exponent, DRAIN_RETRY_MAX_MS);
}

/**
 * Ouve a rede, o AppState e a fila, e drena só as despesas do usuário
 * autenticado. Montar apenas dentro do layout autenticado: sem sessão
 * não há drain.
 */
export function OfflineSyncProvider({
  children,
  uploadReceipt = receiptUploadRepository.uploadReceipt,
  createExpense = expenseRepository.create,
  deleteReceipt = deleteQueuedReceipt,
}: PropsWithChildren<OfflineSyncHandlers>) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const [items, setItems] = useState<OfflineQueueItem[]>([]);
  const [isOffline, setIsOffline] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  // Ação manual da lista ("Sincronizar agora"): chama o drain vigente.
  const drainRef = useRef<() => void>(() => undefined);
  const syncPending = useCallback(() => {
    drainRef.current();
  }, []);

  useEffect(() => {
    let active = true;
    let drainLock: Promise<DrainStopReason> | null = null;
    let rerun = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;
    const offlineRef = { current: false };
    const knownRef = { current: false };

    const clearRetryTimer = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const reload = async () => {
      try {
        const queue = await readOfflineQueue();
        if (active) {
          setItems(queue);
        }
      } catch (error) {
        console.warn('Falha ao recarregar a fila offline.', error);
      }
    };

    const scheduleRetryIfPending = async () => {
      if (
        !active ||
        !knownRef.current ||
        offlineRef.current ||
        !userIdRef.current ||
        retryTimer
      ) {
        return;
      }

      const currentUserId = userIdRef.current;
      try {
        const queue = await readOfflineQueue();
        if (
          !active ||
          offlineRef.current ||
          userIdRef.current !== currentUserId
        ) {
          return;
        }

        const hasPending = queue.some(
          (item) => item.userId === currentUserId && item.status === 'pending',
        );
        if (!hasPending) {
          retryAttempt = 0;
          return;
        }
      } catch (error) {
        console.warn(
          'Não foi possível conferir pendências da fila offline.',
          error,
        );
        if (
          !active ||
          offlineRef.current ||
          userIdRef.current !== currentUserId ||
          retryTimer
        ) {
          return;
        }
      }

      const delay = drainRetryDelayMs(retryAttempt);
      retryAttempt += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        runDrain();
      }, delay);
    };

    const runDrain = (options?: { resetBackoff?: boolean }) => {
      clearRetryTimer();
      if (options?.resetBackoff) {
        retryAttempt = 0;
      }

      const currentUserId = userIdRef.current;
      if (!currentUserId || !knownRef.current || offlineRef.current) {
        return;
      }
      if (drainLock) {
        rerun = true;
        return;
      }

      const job = (async () => {
        if (active) {
          setIsSyncing(true);
        }
        let stopReason: DrainStopReason;
        try {
          await recoverInterruptedSync();
          stopReason = await drainOfflineQueue({
            userId: currentUserId,
            isStillOnline: () => knownRef.current && !offlineRef.current,
            isStillCurrentUser: () =>
              active && userIdRef.current === currentUserId,
            uploadReceipt,
            createExpense,
            deleteReceipt,
            onItemSynced: () => {
              void queryClient.invalidateQueries({
                queryKey: expenseQueryKeys.lists(),
              });
            },
          });
        } catch (error) {
          console.warn('Falha ao drenar a fila offline.', error);
          stopReason = 'paused';
          try {
            await recoverInterruptedSync();
          } catch (recoverError) {
            console.warn(
              'Não foi possível recuperar itens interrompidos da fila offline.',
              recoverError,
            );
          }
        } finally {
          if (active) {
            setIsSyncing(false);
          }
          await reload();
        }
        return stopReason;
      })();

      drainLock = job;
      void job.finally(() => {
        if (drainLock === job) {
          drainLock = null;
        }
        if (!active) {
          return;
        }
        if (rerun && !offlineRef.current) {
          rerun = false;
          runDrain();
          return;
        }
        void job
          .then((stopReason) => {
            if (!active) {
              return;
            }
            if (stopReason === 'done' || stopReason === 'unauthorized') {
              retryAttempt = 0;
              return;
            }
            void scheduleRetryIfPending();
          })
          .catch((error: unknown) => {
            console.warn('Falha ao concluir o drain da fila offline.', error);
            if (active) {
              setIsSyncing(false);
            }
            void scheduleRetryIfPending();
          });
      });
    };

    drainRef.current = () => {
      runDrain({ resetBackoff: true });
    };

    // Rede, timeout ou 5xx no drain devolvem o item a `pending`. Com
    // pendências, rede ok e sessão atual, o drain retenta com backoff
    // enquanto o app permanece em foreground. AppState, enqueue, volta
    // da rede e "Sincronizar agora" disparam na hora.
    const appStateSubscription = AppState.addEventListener(
      'change',
      (state) => {
        if (state === 'active') {
          runDrain({ resetBackoff: true });
        }
      },
    );

    const unsubscribeQueue = subscribeOfflineQueue((reason) => {
      void reload();
      if (reason === 'enqueue' || reason === 'retry') {
        runDrain({ resetBackoff: true });
      }
    });

    const unsubscribeNet = NetInfo.addEventListener((state) => {
      const offline = isOfflineNetState(state);
      const becameOnline = offlineRef.current && !offline;
      offlineRef.current = offline;
      knownRef.current = true;
      if (active) {
        setIsOffline(offline);
      }
      if (offline) {
        clearRetryTimer();
      }
      if (becameOnline) {
        runDrain({ resetBackoff: true });
      }
    });

    void (async () => {
      try {
        await recoverInterruptedSync();
      } catch (error) {
        console.warn(
          'Não foi possível recuperar itens interrompidos da fila offline.',
          error,
        );
      }
      if (!active) {
        return;
      }
      try {
        const state = await NetInfo.fetch();
        if (!active) {
          return;
        }
        offlineRef.current = isOfflineNetState(state);
        knownRef.current = true;
        setIsOffline(offlineRef.current);
      } catch (error) {
        console.warn(
          'Não foi possível ler o estado da rede para a fila offline.',
          error,
        );
        return;
      }
      await reload();
      if (!active) {
        return;
      }
      runDrain({ resetBackoff: true });
    })().catch((error: unknown) => {
      console.warn('Falha ao iniciar a sincronização offline.', error);
      if (active) {
        setIsSyncing(false);
      }
      void scheduleRetryIfPending();
    });

    return () => {
      active = false;
      clearRetryTimer();
      unsubscribeQueue();
      unsubscribeNet();
      appStateSubscription.remove();
    };
  }, [createExpense, deleteReceipt, queryClient, uploadReceipt, userId]);

  const snapshot = useMemo<OfflineSyncSnapshot>(() => {
    const mine = userId ? items.filter((item) => item.userId === userId) : [];
    return {
      isOffline,
      isSyncing,
      pendingCount: mine.filter((item) => item.status === 'pending').length,
      syncingCount: mine.filter((item) => item.status === 'syncing').length,
      failedItems: mine
        .filter((item) => item.status === 'failed')
        .map((item) => ({
          id: item.id,
          lastError: item.lastError,
          idempotencyConflict: item.idempotencyConflict,
        })),
      syncPending,
    };
  }, [isOffline, isSyncing, items, syncPending, userId]);

  return (
    <OfflineSyncContext.Provider value={snapshot}>
      {children}
    </OfflineSyncContext.Provider>
  );
}

export function useOfflineSync(): OfflineSyncSnapshot {
  return useContext(OfflineSyncContext);
}

export function useOfflineBannerMessages(): ReturnType<
  typeof buildOfflineBannerMessages
> {
  return buildOfflineBannerMessages(useOfflineSync());
}
