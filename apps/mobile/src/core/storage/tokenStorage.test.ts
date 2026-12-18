import type { AuthUser } from '@expenseapp/shared';
import * as SecureStore from 'expo-secure-store';
import { saveStoredSession, SESSION_STORAGE_KEYS } from './tokenStorage';

const user: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Ana',
  email: 'ana@jrsistemas.com.br',
  role: 'EMPLOYEE',
  organization: {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'JrSistemas',
    slug: 'jrsistemas',
  },
};

describe('tokenStorage', () => {
  it('limpa a primeira chave gravada e propaga uma falha na segunda escrita', async () => {
    const setItemAsync = jest.mocked(SecureStore.setItemAsync);
    const defaultSetItem = setItemAsync.getMockImplementation();
    if (!defaultSetItem) {
      throw new Error('Mock do SecureStore sem implementação padrão.');
    }
    const writeError = new Error('Falha na segunda escrita');
    setItemAsync
      .mockImplementationOnce(defaultSetItem)
      .mockRejectedValueOnce(writeError);

    await expect(
      saveStoredSession({ accessToken: 'token', user }),
    ).rejects.toBe(writeError);

    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(
      SESSION_STORAGE_KEYS.accessToken,
    );
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(
      SESSION_STORAGE_KEYS.user,
    );
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBeNull();
  });
});
