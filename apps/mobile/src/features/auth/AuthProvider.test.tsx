import {
  authUserSchema,
  updatePushTokenResponseSchema,
} from '@expenseapp/shared';
import type { AuthUser, LoginResponse } from '@expenseapp/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import type { PropsWithChildren } from 'react';
import { ApiError, apiRequest } from '@/core/api/httpClient';
import { getExpoPushToken } from '@/core/notifications/pushService';
import {
  saveStoredSession,
  SESSION_STORAGE_KEYS,
} from '@/core/storage/tokenStorage';
import type { AuthRepository } from '@/features/auth/repositories/AuthRepository';
import { AuthProvider, useAuth } from './AuthProvider';

jest.mock('@/core/notifications/pushService', () => ({
  getExpoPushToken: jest.fn(),
}));

const mockGetExpoPushToken = jest.mocked(getExpoPushToken);
const credentials = { email: 'ana@jrsistemas.com.br', password: '123456' };

const cachedUser: AuthUser = {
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

const updatedUser: AuthUser = { ...cachedUser, name: 'Ana Atualizada' };
const nextUser: AuthUser = {
  ...cachedUser,
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Nova sessão',
};
const cachedSession: LoginResponse = {
  accessToken: 'token-antigo',
  user: cachedUser,
};
const nextSession: LoginResponse = {
  accessToken: 'token-novo',
  user: nextUser,
};

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function createRepository(): jest.Mocked<AuthRepository> {
  return {
    login: jest.fn().mockResolvedValue(nextSession),
    me: jest
      .fn()
      .mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'Sem rede')),
    updatePushToken: jest.fn().mockResolvedValue({ success: true }),
    clearPushToken: jest.fn().mockResolvedValue({ success: true }),
  };
}

function createRepositoryWithRealPushCleanup(): AuthRepository {
  return {
    ...createRepository(),
    clearPushToken: () =>
      apiRequest('/auth/push-token', updatePushTokenResponseSchema, {
        method: 'DELETE',
      }),
  };
}

async function renderAuth(initialRepository: AuthRepository) {
  const queryClient = new QueryClient();
  let repository = initialRepository;
  function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthProvider repository={repository}>{children}</AuthProvider>
      </QueryClientProvider>
    );
  }

  const rendered = await renderHook(() => useAuth(), { wrapper: Wrapper });
  return {
    queryClient,
    ...rendered,
    replaceRepository(nextRepository: AuthRepository) {
      repository = nextRepository;
      rendered.rerender(undefined);
    },
  };
}

function mockResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(body),
  } as unknown as Response;
}

describe('AuthProvider', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockGetExpoPushToken.mockReset().mockResolvedValue(null);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(['null', 'erro'])(
    'persiste token e usuário no login mesmo com push em %s',
    async (pushOutcome) => {
      if (pushOutcome === 'erro') {
        mockGetExpoPushToken.mockRejectedValue(new Error('Push indisponível'));
      }
      const repository = createRepository();
      const { result } = await renderAuth(repository);
      await waitFor(() =>
        expect(result.current.status).toBe('unauthenticated'),
      );

      await act(async () => {
        await result.current.signIn(credentials);
      });

      expect(result.current.status).toBe('authenticated');
      expect(result.current.user).toEqual(nextUser);
      await expect(
        SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
      ).resolves.toBe(nextSession.accessToken);
      expect(
        JSON.parse(
          (await SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user)) ?? '',
        ),
      ).toEqual(nextUser);
    },
  );

  it('envia o expoPushToken ao repositório sem bloquear o login', async () => {
    mockGetExpoPushToken.mockResolvedValue('ExponentPushToken[abc]');
    const repository = createRepository();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('unauthenticated'));

    await act(async () => {
      await result.current.signIn(credentials);
    });

    expect(result.current.status).toBe('authenticated');
    await waitFor(() =>
      expect(repository.updatePushToken).toHaveBeenCalledWith({
        expoPushToken: 'ExponentPushToken[abc]',
      }),
    );
  });

  it('aguarda o PATCH em voo antes do DELETE sem atrasar o logout local', async () => {
    mockGetExpoPushToken.mockResolvedValue('ExponentPushToken[abc]');
    const repository = createRepository();
    const pendingUpdate = deferred<{ success: boolean }>();
    repository.updatePushToken.mockReturnValueOnce(pendingUpdate.promise);
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('unauthenticated'));

    await act(async () => {
      await result.current.signIn(credentials);
    });
    await waitFor(() =>
      expect(repository.updatePushToken).toHaveBeenCalledTimes(1),
    );

    await act(async () => {
      await result.current.signOut();
    });

    expect(result.current.status).toBe('unauthenticated');
    expect(result.current.accessToken).toBeNull();
    expect(repository.clearPushToken).not.toHaveBeenCalled();

    await act(async () => {
      pendingUpdate.resolve({ success: true });
      await pendingUpdate.promise;
    });
    await waitFor(() =>
      expect(repository.clearPushToken).toHaveBeenCalledTimes(1),
    );
  });

  it('aguarda o DELETE pendente antes do PATCH de um novo login na mesma conta', async () => {
    await saveStoredSession(cachedSession);
    const repository = createRepository();
    const pendingCleanup = deferred<{ success: boolean }>();
    repository.clearPushToken.mockReturnValueOnce(pendingCleanup.promise);
    repository.login.mockResolvedValue({ ...nextSession, user: cachedUser });
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));

    await act(async () => {
      await result.current.signOut();
    });
    await waitFor(() =>
      expect(repository.clearPushToken).toHaveBeenCalledTimes(1),
    );
    mockGetExpoPushToken
      .mockClear()
      .mockResolvedValue('ExponentPushToken[novo]');

    await act(async () => {
      await result.current.signIn(credentials);
    });
    await waitFor(() => expect(mockGetExpoPushToken).toHaveBeenCalledTimes(1));
    await act(async () => Promise.resolve());

    expect(result.current.status).toBe('authenticated');
    expect(result.current.user).toEqual(cachedUser);
    expect(repository.updatePushToken).not.toHaveBeenCalled();

    await act(async () => {
      pendingCleanup.resolve({ success: true });
      await pendingCleanup.promise;
    });
    await waitFor(() =>
      expect(repository.updatePushToken).toHaveBeenCalledWith({
        expoPushToken: 'ExponentPushToken[novo]',
      }),
    );
  });

  it('não sobrescreve o cleanup pendente em um segundo signOut durante o DELETE', async () => {
    await saveStoredSession(cachedSession);
    const repository = createRepository();
    const pendingCleanup = deferred<{ success: boolean }>();
    repository.clearPushToken.mockReturnValueOnce(pendingCleanup.promise);
    repository.login.mockResolvedValue({ ...nextSession, user: cachedUser });
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));

    await act(async () => {
      await result.current.signOut();
    });
    await act(async () => {
      await result.current.signOut();
    });
    await act(async () => Promise.resolve());

    expect(repository.clearPushToken).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('unauthenticated');
    mockGetExpoPushToken
      .mockClear()
      .mockResolvedValue('ExponentPushToken[novo]');

    await act(async () => {
      await result.current.signIn(credentials);
    });
    await waitFor(() => expect(mockGetExpoPushToken).toHaveBeenCalledTimes(1));
    await act(async () => Promise.resolve());

    expect(result.current.status).toBe('authenticated');
    expect(result.current.user).toEqual(cachedUser);
    expect(repository.updatePushToken).not.toHaveBeenCalled();

    await act(async () => {
      pendingCleanup.resolve({ success: true });
      await pendingCleanup.promise;
    });
    await waitFor(() =>
      expect(repository.updatePushToken).toHaveBeenCalledWith({
        expoPushToken: 'ExponentPushToken[novo]',
      }),
    );
    expect(repository.clearPushToken).toHaveBeenCalledTimes(1);
  });

  it('novo signIn sem token de push não escapa do cleanup pendente', async () => {
    await saveStoredSession(cachedSession);
    const repository = createRepository();
    const pendingCleanup = deferred<{ success: boolean }>();
    repository.clearPushToken.mockReturnValueOnce(pendingCleanup.promise);
    repository.login.mockResolvedValue({ ...nextSession, user: cachedUser });
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));

    await act(async () => {
      await result.current.signOut();
    });
    await act(async () => {
      await result.current.signOut();
    });
    await waitFor(() =>
      expect(repository.clearPushToken).toHaveBeenCalledTimes(1),
    );
    mockGetExpoPushToken.mockClear().mockResolvedValue(null);

    await act(async () => {
      await result.current.signIn(credentials);
    });
    await waitFor(() => expect(mockGetExpoPushToken).toHaveBeenCalledTimes(1));
    await act(async () => Promise.resolve());

    expect(result.current.status).toBe('authenticated');
    expect(repository.updatePushToken).not.toHaveBeenCalled();

    mockGetExpoPushToken.mockResolvedValue('ExponentPushToken[novo]');
    await act(async () => {
      await result.current.signIn(credentials);
    });
    await waitFor(() => expect(mockGetExpoPushToken).toHaveBeenCalledTimes(2));
    await act(async () => Promise.resolve());

    expect(repository.updatePushToken).not.toHaveBeenCalled();

    await act(async () => {
      pendingCleanup.resolve({ success: true });
      await pendingCleanup.promise;
    });
    await waitFor(() =>
      expect(repository.updatePushToken).toHaveBeenCalledWith({
        expoPushToken: 'ExponentPushToken[novo]',
      }),
    );
  });

  it('não repete PATCH para o mesmo token na hidratação e aceita um token novo', async () => {
    mockGetExpoPushToken.mockResolvedValue('ExponentPushToken[abc]');
    const repository = createRepository();
    const { result, replaceRepository } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('unauthenticated'));

    await act(async () => {
      await result.current.signIn(credentials);
    });
    await waitFor(() =>
      expect(repository.updatePushToken).toHaveBeenCalledTimes(1),
    );

    const rehydratedRepository = createRepository();
    await act(async () => {
      replaceRepository(rehydratedRepository);
    });
    await waitFor(() =>
      expect(rehydratedRepository.me).toHaveBeenCalledTimes(1),
    );
    await act(async () => Promise.resolve());
    expect(rehydratedRepository.updatePushToken).not.toHaveBeenCalled();

    mockGetExpoPushToken.mockResolvedValue('ExponentPushToken[def]');
    const changedTokenRepository = createRepository();
    await act(async () => {
      replaceRepository(changedTokenRepository);
    });
    await waitFor(() =>
      expect(changedTokenRepository.updatePushToken).toHaveBeenCalledWith({
        expoPushToken: 'ExponentPushToken[def]',
      }),
    );
  });

  it('rejeita o login e permanece deslogado se a escrita local falhar', async () => {
    const repository = createRepository();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('unauthenticated'));
    jest
      .mocked(SecureStore.setItemAsync)
      .mockRejectedValueOnce(new Error('Falha de I/O'));

    await act(async () => {
      await expect(result.current.signIn(credentials)).rejects.toThrow(
        'Falha de I/O',
      );
    });

    expect(result.current.status).toBe('unauthenticated');
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBeNull();
  });

  it('não deixa uma escrita pendente do login recriar a sessão após signOut', async () => {
    const repository = createRepository();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('unauthenticated'));
    const firstWrite = deferred<void>();
    jest
      .mocked(SecureStore.setItemAsync)
      .mockImplementationOnce(() => firstWrite.promise);

    let signInPromise!: Promise<void>;
    await act(async () => {
      signInPromise = result.current.signIn(credentials);
      await waitFor(() =>
        expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1),
      );
    });
    let signOutPromise!: Promise<void>;
    await act(async () => {
      signOutPromise = result.current.signOut();
      await Promise.resolve();
    });
    await act(async () => {
      firstWrite.resolve();
      await Promise.all([signInPromise, signOutPromise]);
    });

    expect(result.current.status).toBe('unauthenticated');
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBeNull();
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user),
    ).resolves.toBeNull();
  });

  it('hidrata o cache como autenticado e mantém a sessão sem rede', async () => {
    await saveStoredSession(cachedSession);
    const repository = createRepository();
    const { result } = await renderAuth(repository);

    await waitFor(() => expect(result.current.status).toBe('authenticated'));
    await waitFor(() => expect(repository.me).toHaveBeenCalledTimes(1));

    expect(result.current.accessToken).toBe(cachedSession.accessToken);
    expect(result.current.user).toEqual(cachedUser);
    expect(repository.login).not.toHaveBeenCalled();
  });

  it('atualiza o usuário em memória e no cache quando me retorna 200', async () => {
    await saveStoredSession(cachedSession);
    const repository = createRepository();
    repository.me.mockResolvedValue(updatedUser);
    const { result } = await renderAuth(repository);

    await waitFor(() => expect(result.current.user).toEqual(updatedUser));

    expect(result.current.status).toBe('authenticated');
    expect(
      JSON.parse(
        (await SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user)) ?? '',
      ),
    ).toEqual(updatedUser);
  });

  it('limpa uma única vez no 401 da revalidação e não chama me novamente', async () => {
    await saveStoredSession(cachedSession);
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      mockResponse(401, {
        code: 'UNAUTHORIZED',
        message: 'Não autenticado',
      }),
    );
    const repository = createRepository();
    repository.me.mockImplementation(() =>
      apiRequest('/auth/me', authUserSchema),
    );
    const { result } = await renderAuth(repository);

    await waitFor(() => expect(result.current.status).toBe('unauthenticated'));
    await act(async () => Promise.resolve());

    expect(repository.me).toHaveBeenCalledTimes(1);
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledTimes(2);
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBeNull();
  });

  it('desloga e remove um cache com JSON corrompido sem chamar me', async () => {
    await SecureStore.setItemAsync(
      SESSION_STORAGE_KEYS.accessToken,
      cachedSession.accessToken,
    );
    await SecureStore.setItemAsync(SESSION_STORAGE_KEYS.user, '{inválido');
    const repository = createRepository();
    const { result } = await renderAuth(repository);

    await waitFor(() => expect(result.current.status).toBe('unauthenticated'));

    expect(repository.me).not.toHaveBeenCalled();
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBeNull();
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user),
    ).resolves.toBeNull();
  });

  it('signOut sem sessão não chama a limpeza remota do push', async () => {
    const repository = createRepository();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('unauthenticated'));

    await act(async () => {
      await result.current.signOut();
    });
    await act(async () => Promise.resolve());

    expect(repository.clearPushToken).not.toHaveBeenCalled();
  });

  it('signOut limpa SecureStore, estado e cache do React Query', async () => {
    await saveStoredSession(cachedSession);
    const repository = createRepository();
    const { queryClient, result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));
    queryClient.setQueryData(['despesas'], [{ id: 'expense-1' }]);

    await act(async () => {
      await result.current.signOut();
    });

    expect(repository.clearPushToken).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('unauthenticated');
    expect(result.current.user).toBeNull();
    expect(queryClient.getQueryData(['despesas'])).toBeUndefined();
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBeNull();
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user),
    ).resolves.toBeNull();
  });

  it('signOut limpa a sessão local mesmo se a remoção do push falhar', async () => {
    await saveStoredSession(cachedSession);
    const repository = createRepository();
    repository.clearPushToken.mockRejectedValueOnce(new Error('Sem rede'));
    const { queryClient, result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));
    queryClient.setQueryData(['despesas'], [{ id: 'expense-1' }]);

    await act(async () => {
      await result.current.signOut();
    });

    expect(repository.clearPushToken).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('unauthenticated');
    expect(result.current.user).toBeNull();
    expect(queryClient.getQueryData(['despesas'])).toBeUndefined();
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBeNull();
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user),
    ).resolves.toBeNull();
  });

  it('não bloqueia o logout local esperando a limpeza remota do push', async () => {
    await saveStoredSession(cachedSession);
    const repository = createRepository();
    const pushCleanup = deferred<{ success: boolean }>();
    repository.clearPushToken.mockReturnValueOnce(pushCleanup.promise);
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));

    await act(async () => {
      await result.current.signOut();
    });

    expect(repository.clearPushToken).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('unauthenticated');
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBeNull();

    await act(async () => {
      pushCleanup.resolve({ success: true });
      await pushCleanup.promise;
    });
  });

  it('DELETE real do logout usa o token antigo após limpar a sessão local', async () => {
    await saveStoredSession(cachedSession);
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(mockResponse(200, { success: true }));
    const repository = createRepositoryWithRealPushCleanup();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));

    await act(async () => {
      await result.current.signOut();
    });

    expect(result.current.status).toBe('unauthenticated');
    expect(result.current.accessToken).toBeNull();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/push-token'),
      expect.objectContaining({
        method: 'DELETE',
        headers: { Authorization: 'Bearer token-antigo' },
      }),
    );
  });

  it('DELETE real pendente mantém o token antigo após um novo login', async () => {
    await saveStoredSession(cachedSession);
    const pendingResponse = deferred<Response>();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockReturnValue(pendingResponse.promise);
    const repository = createRepositoryWithRealPushCleanup();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));

    await act(async () => {
      await result.current.signOut();
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await act(async () => {
      await result.current.signIn(credentials);
    });

    expect(result.current.status).toBe('authenticated');
    expect(result.current.accessToken).toBe('token-novo');
    const requestInit = fetchMock.mock.calls[0]?.[1];
    expect(requestInit).toMatchObject({
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-antigo' },
    });
    expect(requestInit?.headers).not.toEqual({
      Authorization: 'Bearer token-novo',
    });

    await act(async () => {
      pendingResponse.resolve(mockResponse(200, { success: true }));
      await pendingResponse.promise;
    });
  });

  it('tenta limpar o SecureStore uma segunda vez após uma falha', async () => {
    await saveStoredSession(cachedSession);
    const repository = createRepository();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));
    jest
      .mocked(SecureStore.deleteItemAsync)
      .mockRejectedValueOnce(new Error('Falha temporária'));

    await act(async () => {
      await result.current.signOut();
    });

    expect(SecureStore.deleteItemAsync).toHaveBeenCalledTimes(4);
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBeNull();
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user),
    ).resolves.toBeNull();
  });

  it('não deixa uma remoção antiga apagar a sessão de um novo signIn', async () => {
    await saveStoredSession(cachedSession);
    const repository = createRepository();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));
    const oldDelete = deferred<void>();
    jest
      .mocked(SecureStore.deleteItemAsync)
      .mockImplementationOnce(() => oldDelete.promise);

    let signOutPromise!: Promise<void>;
    await act(async () => {
      signOutPromise = result.current.signOut();
      await waitFor(() =>
        expect(SecureStore.deleteItemAsync).toHaveBeenCalledTimes(2),
      );
    });
    let signInPromise!: Promise<void>;
    await act(async () => {
      signInPromise = result.current.signIn(credentials);
      await Promise.resolve();
    });
    await act(async () => {
      oldDelete.resolve();
      await Promise.all([signOutPromise, signInPromise]);
    });

    expect(result.current.status).toBe('authenticated');
    expect(result.current.user).toEqual(nextUser);
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBe(nextSession.accessToken);
    expect(
      JSON.parse(
        (await SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user)) ?? '',
      ),
    ).toEqual(nextUser);
  });

  it('descarta me que resolve depois do signOut', async () => {
    await saveStoredSession(cachedSession);
    const oldMe = deferred<AuthUser>();
    const repository = createRepository();
    repository.me.mockReturnValue(oldMe.promise);
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(repository.me).toHaveBeenCalledTimes(1));

    await act(async () => {
      await result.current.signOut();
    });
    await act(async () => {
      oldMe.resolve(updatedUser);
      await oldMe.promise;
    });

    expect(result.current.status).toBe('unauthenticated');
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    ).resolves.toBeNull();
    await expect(
      SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user),
    ).resolves.toBeNull();
  });

  it('descarta me antigo que resolve depois de outro signIn', async () => {
    await saveStoredSession(cachedSession);
    const oldMe = deferred<AuthUser>();
    const repository = createRepository();
    repository.me.mockReturnValue(oldMe.promise);
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(repository.me).toHaveBeenCalledTimes(1));

    await act(async () => {
      await result.current.signIn(credentials);
    });
    await act(async () => {
      oldMe.resolve(updatedUser);
      await oldMe.promise;
    });

    expect(result.current.status).toBe('authenticated');
    expect(result.current.accessToken).toBe(nextSession.accessToken);
    expect(result.current.user).toEqual(nextUser);
    expect(
      JSON.parse(
        (await SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user)) ?? '',
      ),
    ).toEqual(nextUser);
  });

  it('descarta push que resolve depois do signOut', async () => {
    await saveStoredSession(cachedSession);
    const oldPush = deferred<string>();
    mockGetExpoPushToken.mockReturnValue(oldPush.promise);
    const repository = createRepository();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(mockGetExpoPushToken).toHaveBeenCalledTimes(1));

    await act(async () => {
      await result.current.signOut();
    });
    await act(async () => {
      oldPush.resolve('ExponentPushToken[antigo]');
      await oldPush.promise;
    });

    expect(repository.updatePushToken).not.toHaveBeenCalled();
  });

  it('descarta push antigo que resolve depois de outro signIn', async () => {
    await saveStoredSession(cachedSession);
    const oldPush = deferred<string>();
    mockGetExpoPushToken
      .mockReturnValueOnce(oldPush.promise)
      .mockResolvedValueOnce('ExponentPushToken[novo]');
    const repository = createRepository();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(mockGetExpoPushToken).toHaveBeenCalledTimes(1));

    await act(async () => {
      await result.current.signIn(credentials);
    });
    await waitFor(() =>
      expect(repository.updatePushToken).toHaveBeenCalledWith({
        expoPushToken: 'ExponentPushToken[novo]',
      }),
    );
    await act(async () => {
      oldPush.resolve('ExponentPushToken[antigo]');
      await oldPush.promise;
    });

    expect(repository.updatePushToken).toHaveBeenCalledTimes(1);
    expect(result.current.accessToken).toBe(nextSession.accessToken);
  });

  it('um 401 atrasado com token antigo não derruba a sessão nova', async () => {
    await saveStoredSession(cachedSession);
    const oldResponse = deferred<Response>();
    jest.spyOn(globalThis, 'fetch').mockReturnValue(oldResponse.promise);
    const repository = createRepository();
    const { result } = await renderAuth(repository);
    await waitFor(() => expect(result.current.status).toBe('authenticated'));

    const oldRequest = apiRequest('/auth/me', authUserSchema);
    const rejection = expect(oldRequest).rejects.toMatchObject({ status: 401 });
    await act(async () => {
      await result.current.signIn(credentials);
    });
    await act(async () => {
      oldResponse.resolve(
        mockResponse(401, { code: 'UNAUTHORIZED', message: 'Não autenticado' }),
      );
      await rejection;
    });

    expect(result.current.status).toBe('authenticated');
    expect(result.current.accessToken).toBe(nextSession.accessToken);
    expect(result.current.user).toEqual(nextUser);
  });
});
