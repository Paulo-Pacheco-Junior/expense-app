import { redirect } from 'next/navigation';
import { ApiUnavailable } from '@/components/api-unavailable';
import { LoginForm } from '@/app/login/login-form';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getSession } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const session = await getSession();

  switch (session.status) {
    case 'authenticated':
      redirect('/');
      break;
    case 'unavailable':
      return <ApiUnavailable />;
    case 'anonymous':
      return (
        <main className="flex min-h-full flex-1 items-center justify-center px-4 py-12">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Painel do gestor</CardTitle>
              <CardDescription>
                Demonstração multi-tenant. JrSistemas e PjDev são empresas
                separadas: o que existe em uma não aparece na outra.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <LoginForm />
            </CardContent>
          </Card>
        </main>
      );
    default: {
      const unreachable: never = session;
      return unreachable;
    }
  }
}
