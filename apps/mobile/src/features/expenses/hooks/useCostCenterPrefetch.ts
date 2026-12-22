import NetInfo from '@react-native-community/netinfo';
import { useEffect } from 'react';
import { isOfflineNetState } from '@/core/offline/connectivity';
import { useAuth } from '@/features/auth/AuthProvider';
import type { CostCenterRepository } from '../repositories/CostCenterRepository';
import { costCenterRepository } from '../repositories/CostCenterRepository';
import { saveCostCenterCache } from '../storage/costCenterCache';

export type UseCostCenterPrefetchDeps = {
  repository?: Pick<CostCenterRepository, 'list'>;
  saveCostCenters?: typeof saveCostCenterCache;
};

/**
 * Pré-carrega os centros de custo ativos na sessão autenticada e grava
 * o cache por `userId` (só `id`/`name`/`code`, sem JWT nem
 * `organizationId`). O roteiro "login online → modo avião → Nova
 * despesa" funciona sem abrir a tela antes: quando o GET de Nova
 * despesa falhar por rede, o cache já existe e libera os chips e o
 * enqueue.
 *
 * Best-effort: falha (rede/4xx/5xx) apenas loga — a tela Nova despesa
 * segue o próprio fluxo de loading/erro/retry. Aberta sem rede, a
 * tentativa é refeita quando a conexão volta, até gravar uma vez.
 */
export function useCostCenterPrefetch(
  deps: UseCostCenterPrefetchDeps = {},
): void {
  const { user } = useAuth();
  const {
    repository = costCenterRepository,
    saveCostCenters = saveCostCenterCache,
  } = deps;
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) {
      return;
    }
    let active = true;
    let succeeded = false;
    let inFlight = false;

    const run = async (): Promise<void> => {
      if (inFlight || succeeded) {
        return;
      }
      inFlight = true;
      try {
        const list = await repository.list();
        if (!active || succeeded) {
          return;
        }
        await saveCostCenters(userId, list);
        succeeded = true;
      } catch (error) {
        console.warn(
          'Não foi possível pré-carregar os centros de custo.',
          error,
        );
      } finally {
        inFlight = false;
      }
    };

    void run();

    // Sessão aberta offline: a tentativa inicial falha por rede e nada
    // é gravado. Quando a conexão volta, o prefetch é refeito.
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (!isOfflineNetState(state)) {
        void run();
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [repository, saveCostCenters, userId]);
}
