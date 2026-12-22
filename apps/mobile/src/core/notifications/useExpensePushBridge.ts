import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { expenseQueryKeys } from '@/features/expenses/models/expense-query-keys';
import { subscribeToExpensePushEvents } from './pushService';

/**
 * Push real no app: em foreground invalida listas (e o detalhe, se o
 * payload trouxer `expenseId`); o toque abre o detalhe quando a sessão
 * já está autenticada. Sem auth, a navegação espera apenas a hidratação
 * da própria sessão do aparelho — push recebido sem sessão
 * (`unauthenticated`) é descartado e não atravessa logout/troca de
 * usuário.
 */
export function useExpensePushBridge(): void {
  const queryClient = useQueryClient();
  const { status } = useAuth();
  const router = useRouter();
  const statusRef = useRef(status);
  const routerRef = useRef(router);
  const pendingExpenseId = useRef<string | null | undefined>(undefined);
  statusRef.current = status;
  routerRef.current = router;

  const flushNavigation = useCallback(() => {
    if (statusRef.current !== 'authenticated') {
      return;
    }
    if (pendingExpenseId.current === undefined) {
      return;
    }
    const expenseId = pendingExpenseId.current;
    pendingExpenseId.current = undefined;
    if (expenseId) {
      routerRef.current.push({
        pathname: '/expenses/[id]',
        params: { id: expenseId },
      });
      return;
    }
    routerRef.current.push('/');
  }, []);

  useEffect(() => {
    return subscribeToExpensePushEvents((event) => {
      if (event.type === 'received') {
        void queryClient.invalidateQueries({
          queryKey: expenseQueryKeys.lists(),
        });
        if (event.expenseId) {
          void queryClient.invalidateQueries({
            queryKey: expenseQueryKeys.detail(event.expenseId),
          });
        }
        return;
      }
      if (statusRef.current === 'unauthenticated') {
        // Sem sessão autenticada (nem em hidratação): o toque não pode
        // virar navegação pendente para um login futuro de outro usuário.
        pendingExpenseId.current = undefined;
        return;
      }
      pendingExpenseId.current = event.expenseId;
      flushNavigation();
    });
  }, [flushNavigation, queryClient]);

  useEffect(() => {
    if (status === 'unauthenticated') {
      // Logout ou hidratação sem sessão: descarta qualquer navegação
      // pendente de push, ela pertence à sessão que a recebeu.
      pendingExpenseId.current = undefined;
    }
    flushNavigation();
  }, [flushNavigation, status]);
}
