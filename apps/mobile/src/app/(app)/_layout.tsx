import { Redirect, Stack } from 'expo-router';
import { OfflineSyncProvider } from '@/core/offline/OfflineSyncProvider';
import { useAuth } from '@/features/auth/AuthProvider';
import { useCostCenterPrefetch } from '@/features/expenses/hooks/useCostCenterPrefetch';

export default function AppLayout() {
  const { status } = useAuth();
  // Sessão autenticada online grava o cache de centros de custo por
  // usuário: Nova despesa funciona offline depois de um login online.
  useCostCenterPrefetch();

  if (status === 'unauthenticated') {
    return <Redirect href="/login" />;
  }

  return (
    <OfflineSyncProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </OfflineSyncProvider>
  );
}
