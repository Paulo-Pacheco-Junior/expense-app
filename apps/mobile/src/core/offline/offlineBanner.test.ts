import { buildOfflineBannerMessages } from './offlineBanner';

describe('buildOfflineBannerMessages', () => {
  it('anuncia a fila offline no singular e no plural', () => {
    expect(
      buildOfflineBannerMessages({
        isOffline: true,
        isSyncing: false,
        pendingCount: 1,
        syncingCount: 0,
        failedItems: [],
      }).infoMessage,
    ).toBe('Sem conexão · 1 despesa aguardando sincronização');

    expect(
      buildOfflineBannerMessages({
        isOffline: true,
        isSyncing: false,
        pendingCount: 2,
        syncingCount: 0,
        failedItems: [],
      }).infoMessage,
    ).toBe('Sem conexão · 2 despesas aguardando sincronização');
  });

  it('anuncia a sincronização enquanto a rede voltou', () => {
    expect(
      buildOfflineBannerMessages({
        isOffline: false,
        isSyncing: true,
        pendingCount: 1,
        syncingCount: 1,
        failedItems: [],
      }).infoMessage,
    ).toBe('Sincronizando 2 despesas...');
  });

  it('anuncia pendências ociosas com a rede disponível', () => {
    expect(
      buildOfflineBannerMessages({
        isOffline: false,
        isSyncing: false,
        pendingCount: 1,
        syncingCount: 0,
        failedItems: [],
      }).infoMessage,
    ).toBe('1 despesa aguardando sincronização');
  });

  it('expõe o último erro sem esconder o banner informativo', () => {
    const messages = buildOfflineBannerMessages({
      isOffline: false,
      isSyncing: false,
      pendingCount: 1,
      syncingCount: 0,
      failedItems: [
        { id: 'a', lastError: 'Primeiro erro' },
        { id: 'b', lastError: 'Título inválido' },
      ],
    });

    expect(messages.infoMessage).toBe('1 despesa aguardando sincronização');
    expect(messages.errorMessage).toBe('Título inválido');
  });

  it('não mostra banner quando a fila do usuário está vazia', () => {
    expect(
      buildOfflineBannerMessages({
        isOffline: true,
        isSyncing: false,
        pendingCount: 0,
        syncingCount: 0,
        failedItems: [],
      }),
    ).toEqual({ infoMessage: null, errorMessage: null });
  });
});
