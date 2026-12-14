'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@expenseapp/shared/login';
import type { LoginInput } from '@expenseapp/shared/login';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { ApiError, apiRequest } from '@/lib/api-client';
import { sessionResponseSchema } from '@expenseapp/shared/session';

const demoEnabled = process.env.NEXT_PUBLIC_DEMO === 'true';

const DEMO_PASSWORD = '123456';

const DEMOS = [
  {
    label: 'Entrar como Gestor — JrSistemas',
    email: 'gestor@jrsistemas.com.br',
  },
  {
    label: 'Entrar como Gestor — PjDev',
    email: 'gestor@pjdev.com.br',
  },
] as const;

export function LoginForm() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  async function signIn(values: LoginInput) {
    setPending(true);
    setErrorMessage(null);
    try {
      const body = await apiRequest<unknown>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
        skipAuthEvent: true,
      });
      const parsed = sessionResponseSchema.safeParse(body);
      if (!parsed.success) {
        setErrorMessage('A API retornou uma resposta inválida.');
        return;
      }
      queryClient.clear();
      window.location.assign('/');
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('API indisponível.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={form.handleSubmit((values) => {
        void signIn(values);
      })}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">E-mail</Label>
        <Input
          id="email"
          type="email"
          autoComplete="username"
          disabled={pending}
          {...form.register('email')}
        />
        {form.formState.errors.email ? (
          <p className="text-sm text-destructive">
            {form.formState.errors.email.message}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Senha</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          disabled={pending}
          {...form.register('password')}
        />
        {form.formState.errors.password ? (
          <p className="text-sm text-destructive">
            {form.formState.errors.password.message}
          </p>
        ) : null}
      </div>
      {errorMessage ? (
        <p className="text-sm text-destructive" role="alert">
          {errorMessage}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        Entrar
      </Button>
      {demoEnabled ? (
        <>
          <Separator />
          <p className="text-sm text-muted-foreground">
            Cada botão entra em uma organização diferente. A senha de
            demonstração é 123456.
          </p>
          {DEMOS.map((demo) => (
            <Button
              key={demo.email}
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                void signIn({ email: demo.email, password: DEMO_PASSWORD });
              }}
            >
              {demo.label}
            </Button>
          ))}
        </>
      ) : null}
    </form>
  );
}
