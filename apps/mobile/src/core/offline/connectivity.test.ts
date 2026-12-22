import NetInfo from '@react-native-community/netinfo';
import { fetchIsOffline, isOfflineNetState } from './connectivity';

describe('isOfflineNetState', () => {
  it('considera offline só quando isConnected é false', () => {
    expect(
      isOfflineNetState({ isConnected: false, isInternetReachable: true }),
    ).toBe(true);
    expect(
      isOfflineNetState({ isConnected: false, isInternetReachable: false }),
    ).toBe(true);
    expect(
      isOfflineNetState({ isConnected: false, isInternetReachable: null }),
    ).toBe(true);
  });

  it('não trata isInternetReachable false sozinho como offline', () => {
    expect(
      isOfflineNetState({ isConnected: true, isInternetReachable: false }),
    ).toBe(false);
    expect(
      isOfflineNetState({ isConnected: true, isInternetReachable: true }),
    ).toBe(false);
    expect(
      isOfflineNetState({ isConnected: true, isInternetReachable: null }),
    ).toBe(false);
  });

  it('não trata estado ainda desconhecido como offline', () => {
    expect(
      isOfflineNetState({ isConnected: null, isInternetReachable: false }),
    ).toBe(false);
    expect(
      isOfflineNetState({ isConnected: null, isInternetReachable: null }),
    ).toBe(false);
  });
});

describe('fetchIsOffline', () => {
  it('lê o NetInfo e ignora isInternetReachable false com conexão ativa', async () => {
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce({
      isConnected: true,
      isInternetReachable: false,
      type: 'wifi',
    } as Awaited<ReturnType<typeof NetInfo.fetch>>);

    await expect(fetchIsOffline()).resolves.toBe(false);
  });

  it('lê o NetInfo e marca offline quando isConnected é false', async () => {
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce({
      isConnected: false,
      isInternetReachable: false,
      type: 'none',
    } as Awaited<ReturnType<typeof NetInfo.fetch>>);

    await expect(fetchIsOffline()).resolves.toBe(true);
  });
});
