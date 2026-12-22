export type OfflineSyncFailure = {
  id: string;
  lastError?: string;
  /**
   * `failed` por 409 de idempotência: a UI não oferece retry, só
   * descarte/recriação.
   */
  idempotencyConflict?: boolean;
};

export type OfflineSyncSnapshot = {
  isOffline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  syncingCount: number;
  failedItems: readonly OfflineSyncFailure[];
  /**
   * Dispara manualmente o drain das pendências (ação da lista). O
   * snapshot vazio não expõe: `useOfflineSync()` fora do provider não
   * tem fila para drenar.
   */
  syncPending?: () => void;
};

export type OfflineBannerMessages = {
  infoMessage: string | null;
  errorMessage: string | null;
};

export const EMPTY_OFFLINE_SYNC: OfflineSyncSnapshot = {
  isOffline: false,
  isSyncing: false,
  pendingCount: 0,
  syncingCount: 0,
  failedItems: [],
};

function formatCount(count: number): string {
  return count === 1 ? '1 despesa' : `${count} despesas`;
}

function formatWaiting(count: number): string {
  return `${formatCount(count)} aguardando sincronização`;
}

/**
 * Textos do banner da lista. A view só renderiza; a regra fica aqui para
 * os testes do ViewModel não dependerem de layout.
 */
export function buildOfflineBannerMessages(
  snapshot: OfflineSyncSnapshot,
): OfflineBannerMessages {
  const waiting = snapshot.pendingCount + snapshot.syncingCount;
  let infoMessage: string | null = null;

  if (snapshot.isOffline && waiting > 0) {
    infoMessage = `Sem conexão · ${formatWaiting(waiting)}`;
  } else if (!snapshot.isOffline && snapshot.isSyncing && waiting > 0) {
    infoMessage = `Sincronizando ${formatCount(waiting)}...`;
  } else if (!snapshot.isOffline && snapshot.pendingCount > 0) {
    infoMessage = formatWaiting(snapshot.pendingCount);
  }

  if (snapshot.failedItems.length === 0) {
    return { infoMessage, errorMessage: null };
  }

  const lastError = [...snapshot.failedItems]
    .reverse()
    .find((item) => item.lastError)?.lastError;

  return {
    infoMessage,
    errorMessage: lastError ?? 'Não foi possível sincronizar a despesa.',
  };
}
