import type { AuthUser, LoginInput } from '@expenseapp/shared';
import { useQueryClient } from '@tanstack/react-query';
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
import { ApiError, registerHttpClientCallbacks } from '@/core/api/httpClient';
import { getExpoPushToken } from '@/core/notifications/pushService';
import {
  clearStoredSession,
  loadStoredSession,
  saveStoredSession,
  saveStoredUser,
} from '@/core/storage/tokenStorage';
import type { StoredSession } from '@/core/storage/tokenStorage';
import { authRepository } from '@/features/auth/repositories/AuthRepository';
import type { AuthRepository } from '@/features/auth/repositories/AuthRepository';

export type AuthStatus = 'hydrating' | 'authenticated' | 'unauthenticated';

type AuthState = {
  status: AuthStatus;
  accessToken: string | null;
  user: AuthUser | null;
};

type AuthContextValue = AuthState & {
  signIn: (input: LoginInput) => Promise<void>;
  signOut: () => Promise<void>;
};

type BackgroundWork = {
  generation: number;
  accessToken: string;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const unauthenticatedState: AuthState = {
  status: 'unauthenticated',
  accessToken: null,
  user: null,
};

export function AuthProvider({
  children,
  repository = authRepository,
}: PropsWithChildren<{ repository?: AuthRepository }>) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({
    status: 'hydrating',
    accessToken: null,
    user: null,
  });
  const sessionRef = useRef<StoredSession | null>(null);
  const generationRef = useRef(0);
  const mountedRef = useRef(true);
  const storageQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pushRegistrationRef = useRef<Promise<void> | null>(null);
  const pendingPushCleanupRef = useRef<Promise<void> | null>(null);
  const lastRegisteredPushTokenRef = useRef<string | null>(null);
  const pushCleanupAuthRef = useRef<{
    accessToken: string | null;
  } | null>(null);

  const enqueueStorageOperation = useCallback(
    (operation: () => Promise<void>) => {
      const result = storageQueueRef.current.then(operation, operation);
      storageQueueRef.current = result.catch(() => undefined);
      return result;
    },
    [],
  );

  const isCurrentWork = useCallback((work: BackgroundWork) => {
    return (
      mountedRef.current &&
      generationRef.current === work.generation &&
      sessionRef.current?.accessToken === work.accessToken
    );
  }, []);

  const clearSession = useCallback(
    async (originToken?: string, force = false) => {
      const currentSession = sessionRef.current;
      if (
        !force &&
        (!currentSession ||
          (originToken !== undefined &&
            currentSession.accessToken !== originToken))
      ) {
        return;
      }

      generationRef.current += 1;
      sessionRef.current = null;
      lastRegisteredPushTokenRef.current = null;
      if (mountedRef.current) {
        setState(unauthenticatedState);
      }
      queryClient.clear();

      try {
        await enqueueStorageOperation(async () => {
          try {
            await clearStoredSession();
          } catch {
            await clearStoredSession();
          }
        });
      } catch (error) {
        console.warn('Não foi possível limpar a sessão local.', error);
      }
    },
    [enqueueStorageOperation, queryClient],
  );

  const signOut = useCallback(async () => {
    const accessToken = sessionRef.current?.accessToken ?? null;
    if (!accessToken) {
      await clearSession(undefined, true);
      return;
    }

    const pendingPushRegistration = pushRegistrationRef.current;
    const previousCleanup = pendingPushCleanupRef.current;

    const pushCleanup = (async () => {
      try {
        await Promise.allSettled([pendingPushRegistration, previousCleanup]);

        // apiRequest captura o token sincronamente ao criar a requisição. O
        // override termina antes do await para não afetar uma sessão nova.
        pushCleanupAuthRef.current = { accessToken };
        let cleanup: ReturnType<AuthRepository['clearPushToken']>;
        try {
          cleanup = repository.clearPushToken();
        } finally {
          pushCleanupAuthRef.current = null;
        }
        await cleanup;
      } catch (error) {
        console.warn('Não foi possível limpar o token de push.', error);
      }
    })();
    pendingPushCleanupRef.current = pushCleanup;
    void pushCleanup.finally(() => {
      if (pendingPushCleanupRef.current === pushCleanup) {
        pendingPushCleanupRef.current = null;
      }
    });

    await clearSession(undefined, true);
  }, [clearSession, repository]);

  const registerPush = useCallback(
    (work: BackgroundWork): Promise<void> => {
      const registration = (async () => {
        try {
          const expoPushToken = await getExpoPushToken();
          if (!expoPushToken) {
            await pendingPushCleanupRef.current?.catch(() => undefined);
            return;
          }
          if (!isCurrentWork(work)) {
            return;
          }
          if (lastRegisteredPushTokenRef.current === expoPushToken) {
            return;
          }

          const pendingPushCleanup = pendingPushCleanupRef.current;
          if (pendingPushCleanup) {
            await pendingPushCleanup.catch(() => undefined);
            if (!isCurrentWork(work)) {
              return;
            }
          }

          await repository.updatePushToken({ expoPushToken });
          if (isCurrentWork(work)) {
            lastRegisteredPushTokenRef.current = expoPushToken;
          }
        } catch (error) {
          console.warn(
            'Registro de push concluído com falha degradável.',
            error,
          );
        }
      })();

      pushRegistrationRef.current = registration;
      void registration.then(() => {
        if (pushRegistrationRef.current === registration) {
          pushRegistrationRef.current = null;
        }
      });
      return registration;
    },
    [isCurrentWork, repository],
  );

  const revalidateSession = useCallback(
    async (work: BackgroundWork) => {
      try {
        const user = await repository.me();
        if (!isCurrentWork(work)) {
          return;
        }

        await enqueueStorageOperation(() => saveStoredUser(user));
        if (!isCurrentWork(work)) {
          return;
        }

        const currentSession = sessionRef.current;
        if (!currentSession) {
          return;
        }
        sessionRef.current = { ...currentSession, user };
        setState({
          status: 'authenticated',
          accessToken: currentSession.accessToken,
          user,
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await clearSession(work.accessToken);
        } else if (!(error instanceof ApiError)) {
          console.warn(
            'Não foi possível revalidar a sessão em background.',
            error,
          );
        }
      }
    },
    [clearSession, enqueueStorageOperation, isCurrentWork, repository],
  );

  useEffect(() => {
    return registerHttpClientCallbacks({
      getAccessToken: () => {
        const pushCleanupAuth = pushCleanupAuthRef.current;
        return pushCleanupAuth
          ? pushCleanupAuth.accessToken
          : (sessionRef.current?.accessToken ?? null);
      },
      onUnauthorized: (accessToken) => {
        void clearSession(accessToken);
      },
    });
  }, [clearSession]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function hydrate() {
      try {
        const cachedSession = await loadStoredSession();
        if (!active) {
          return;
        }

        if (!cachedSession) {
          sessionRef.current = null;
          setState(unauthenticatedState);
          return;
        }

        sessionRef.current = cachedSession;
        setState({
          status: 'authenticated',
          accessToken: cachedSession.accessToken,
          user: cachedSession.user,
        });

        const work = {
          generation: generationRef.current,
          accessToken: cachedSession.accessToken,
        };
        void revalidateSession(work);
        void registerPush(work);
      } catch (error) {
        if (active) {
          sessionRef.current = null;
          setState(unauthenticatedState);
          console.warn('Não foi possível hidratar a sessão local.', error);
        }
      }
    }

    void hydrate();
    return () => {
      active = false;
    };
  }, [registerPush, revalidateSession]);

  const signIn = useCallback(
    async (input: LoginInput) => {
      const generation = ++generationRef.current;
      sessionRef.current = null;
      lastRegisteredPushTokenRef.current = null;
      if (mountedRef.current) {
        setState(unauthenticatedState);
      }

      const session = await repository.login(input);
      if (!mountedRef.current || generationRef.current !== generation) {
        return;
      }

      await enqueueStorageOperation(() => saveStoredSession(session));
      if (!mountedRef.current || generationRef.current !== generation) {
        return;
      }

      sessionRef.current = session;
      setState({
        status: 'authenticated',
        accessToken: session.accessToken,
        user: session.user,
      });
      void registerPush({ generation, accessToken: session.accessToken });
    },
    [enqueueStorageOperation, registerPush, repository],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, signIn, signOut }),
    [signIn, signOut, state],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  }
  return context;
}
