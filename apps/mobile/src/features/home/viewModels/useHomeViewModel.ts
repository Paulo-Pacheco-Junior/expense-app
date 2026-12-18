import { useAuth } from '@/features/auth/AuthProvider';

export function useHomeViewModel() {
  const { user, signOut } = useAuth();

  return { user, signOut };
}
