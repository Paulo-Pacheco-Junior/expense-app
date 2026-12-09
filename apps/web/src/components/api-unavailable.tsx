'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ApiError, apiRequest } from '@/lib/api-client';

export function ApiUnavailable() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [leaving, setLeaving] = useState(false);

  async function leave() {
    setLeaving(true);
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
      setLeaving(false);
      return;
    }
    queryClient.clear();
    window.location.assign('/login');
  }

  return (
    <main className="flex min-h-full flex-1 items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>API indisponível</CardTitle>
          <CardDescription>
            Não foi possível confirmar a sessão. O acesso continua salvo neste
            navegador até você sair ou a API responder.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button type="button" onClick={() => router.refresh()}>
            Tentar novamente
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={leaving}
            onClick={() => {
              void leave();
            }}
          >
            Sair
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
