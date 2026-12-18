import { Redirect, Slot } from 'expo-router';
import { useAuth } from '@/features/auth/AuthProvider';

export default function AppLayout() {
  const { status } = useAuth();

  if (status === 'unauthenticated') {
    return <Redirect href="/login" />;
  }

  return <Slot />;
}
