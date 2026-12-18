import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@expenseapp/shared';
import type { LoginInput } from '@expenseapp/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ApiError } from '@/core/api/httpClient';
import { env } from '@/core/config/env';
import { useAuth } from '@/features/auth/AuthProvider';

const DEMO_CREDENTIALS: LoginInput = {
  email: 'ana@jrsistemas.com.br',
  password: '123456',
};

export function useLoginViewModel() {
  const { signIn } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  async function login(input: LoginInput) {
    setError(null);
    setIsSubmitting(true);
    try {
      await signIn(input);
    } catch (caughtError) {
      setError(
        caughtError instanceof ApiError
          ? caughtError.message
          : 'Não foi possível entrar. Tente novamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function loginAsDemoEmployee() {
    if (!env.demoEnabled) {
      return;
    }
    await login(DEMO_CREDENTIALS);
  }

  return {
    control: form.control,
    demoEnabled: env.demoEnabled,
    errors: form.formState.errors,
    isSubmitting,
    error,
    login,
    loginAsDemoEmployee,
    submit: form.handleSubmit(login),
  };
}
