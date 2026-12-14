'use client';

import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { ApiError, UNAUTHORIZED_EVENT, apiRequest } from '@/lib/api-client';
import type { SessionUser } from '@expenseapp/shared/session';

type AuthContextValue = {
  user: SessionUser;
  expiresAt: number;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

type AuthProviderProps = {
  user: SessionUser;
  expiresAt: number;
  expiresIn: number;
  children: ReactNode;
};

export function AuthProvider({
  user,
  expiresAt,
  expiresIn,
  children,
}: AuthProviderProps) {
  const queryClient = useQueryClient();
  const redirecting = useRef(false);

  useEffect(() => {
    const timeout = window.setTimeout(
      () => {
        if (redirecting.current) {
          return;
        }
        redirecting.current = true;
        void (async () => {
          try {
            await apiRequest('/api/auth/logout', {
              method: 'POST',
              skipAuthEvent: true,
            });
          } catch {
            // O prazo do servidor já acabou; a navegação acontece mesmo assim.
          } finally {
            queryClient.clear();
            window.location.assign('/login');
          }
        })();
      },
      Math.max(expiresIn, 0) * 1000,
    );

    return () => {
      window.clearTimeout(timeout);
    };
  }, [expiresIn, queryClient]);

  useEffect(() => {
    const onUnauthorized = () => {
      if (redirecting.current) {
        return;
      }
      redirecting.current = true;
      queryClient.clear();
      window.location.assign('/login');
    };

    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [queryClient]);

  async function logout() {
    if (redirecting.current) {
      return;
    }
    try {
      await apiRequest('/api/auth/logout', {
        method: 'POST',
        skipAuthEvent: true,
      });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'Não foi possível encerrar a sessão.';
      toast.error(message);
      return;
    }
    redirecting.current = true;
    queryClient.clear();
    window.location.assign('/login');
  }

  return (
    <AuthContext.Provider value={{ user, expiresAt, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const value = use(AuthContext);
  if (!value) {
    throw new Error('useAuth precisa estar dentro de AuthProvider.');
  }
  return value;
}
