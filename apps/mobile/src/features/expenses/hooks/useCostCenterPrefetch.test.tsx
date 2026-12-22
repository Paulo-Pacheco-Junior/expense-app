import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { ApiError } from '@/core/api/httpClient';
import { costCenterCacheStorageKey } from '../storage/costCenterCache';
import { buildCostCenter } from '../testing/fixtures';
import { useCostCenterPrefetch } from './useCostCenterPrefetch';

const USER_ID = '44444444-4444-4444-8444-444444444444';
const COST_CENTER_A = buildCostCenter();
const COST_CENTER_B = buildCostCenter({
  id: '88888888-8888-4888-8888-888888888888',
  name: 'Operações',
  code: 'OPS',
});

let mockAuthUser: { id: string } | null = { id: USER_ID };

jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ user: mockAuthUser }),
}));

type NetListener = (state: {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
}) => void;

function lastNetListener(): NetListener {
  const calls = jest.mocked(NetInfo.addEventListener).mock.calls;
  const listener = calls[calls.length - 1]?.[0] as NetListener | undefined;
  if (!listener) {
    throw new Error('Nenhum listener de rede registrado pelo prefetch.');
  }
  return listener;
}

beforeEach(() => {
  jest.mocked(NetInfo.addEventListener).mockClear();
});

describe('useCostCenterPrefetch', () => {
  it('pré-carrega os centros ativos e persiste por userId na sessão autenticada', async () => {
    const list = jest.fn(async () => [COST_CENTER_A, COST_CENTER_B]);
    const saveCostCenters = jest.fn(async () => undefined);

    await renderHook(() =>
      useCostCenterPrefetch({ repository: { list }, saveCostCenters }),
    );

    await waitFor(() => {
      expect(saveCostCenters).toHaveBeenCalledWith(USER_ID, [
        COST_CENTER_A,
        COST_CENTER_B,
      ]);
    });
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('o save default grava apenas id/name/code, sem JWT nem organizationId', async () => {
    const list = jest.fn(async () => [COST_CENTER_A, COST_CENTER_B]);

    await renderHook(() => useCostCenterPrefetch({ repository: { list } }));

    await waitFor(async () => {
      expect(
        await AsyncStorage.getItem(costCenterCacheStorageKey(USER_ID)),
      ).toBeTruthy();
    });
    const raw = await AsyncStorage.getItem(costCenterCacheStorageKey(USER_ID));
    expect(raw).not.toContain('token');
    expect(raw).not.toContain(COST_CENTER_A.organizationId);
    expect(JSON.parse(raw ?? '[]')).toEqual([
      { id: COST_CENTER_A.id, name: 'Comercial', code: 'COM' },
      { id: COST_CENTER_B.id, name: 'Operações', code: 'OPS' },
    ]);
  });

  it('falha de rede é degradável e o prefetch retenta quando a conexão volta', async () => {
    const list = jest
      .fn()
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Falha.'))
      .mockResolvedValue([COST_CENTER_A]);
    const saveCostCenters = jest.fn(async () => undefined);

    await renderHook(() =>
      useCostCenterPrefetch({ repository: { list }, saveCostCenters }),
    );

    await waitFor(() => {
      expect(list).toHaveBeenCalledTimes(1);
    });
    expect(saveCostCenters).not.toHaveBeenCalled();

    await act(async () => {
      lastNetListener()({ isConnected: true, isInternetReachable: true });
    });

    await waitFor(() => {
      expect(saveCostCenters).toHaveBeenCalledWith(USER_ID, [COST_CENTER_A]);
    });
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('depois de gravar, novos eventos de rede não repetem o GET', async () => {
    const list = jest.fn(async () => [COST_CENTER_A]);
    const saveCostCenters = jest.fn(async () => undefined);

    await renderHook(() =>
      useCostCenterPrefetch({ repository: { list }, saveCostCenters }),
    );

    await waitFor(() => {
      expect(saveCostCenters).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      // `isInternetReachable` false sozinho não é offline (critério do
      // NetInfo da fila), mas aqui ambos os eventos estão online ou
      // oscilando: o cache já gravado impede qualquer nova tentativa.
      lastNetListener()({ isConnected: true, isInternetReachable: false });
      lastNetListener()({ isConnected: true, isInternetReachable: true });
    });

    expect(list).toHaveBeenCalledTimes(1);
    expect(saveCostCenters).toHaveBeenCalledTimes(1);
  });

  it('sem usuário autenticado não faz GET nem registra listener', async () => {
    mockAuthUser = null;
    try {
      const list = jest.fn(async () => [COST_CENTER_A]);
      const saveCostCenters = jest.fn(async () => undefined);

      await renderHook(() =>
        useCostCenterPrefetch({ repository: { list }, saveCostCenters }),
      );

      expect(list).not.toHaveBeenCalled();
      expect(saveCostCenters).not.toHaveBeenCalled();
      expect(jest.mocked(NetInfo.addEventListener)).not.toHaveBeenCalled();
    } finally {
      mockAuthUser = { id: USER_ID };
    }
  });
});
