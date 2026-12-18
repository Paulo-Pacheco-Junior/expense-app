import { Redirect } from 'expo-router';
import { useAuth } from '@/features/auth/AuthProvider';
import { LoginScreen } from '@/features/auth/views/LoginScreen';

export default function LoginRoute() {
  const { status } = useAuth();

  if (status === 'authenticated') {
    return <Redirect href="/" />;
  }

  return <LoginScreen />;
}
