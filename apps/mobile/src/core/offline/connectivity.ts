import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

/**
 * Offline explícito: `null` (ainda desconhecido) não conta — o app tenta
 * a rede. Só `isConnected === false` enfileira ou pausa o drain.
 * `isInternetReachable === false` sozinho não conta: no Android esse
 * flag oscila mesmo com a API alcançável.
 */
export function isOfflineNetState(
  state: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>,
): boolean {
  return state.isConnected === false;
}

export async function fetchIsOffline(): Promise<boolean> {
  const state = await NetInfo.fetch();
  return isOfflineNetState(state);
}
