import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getSession } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await getSession();
  if (session.status !== 'authenticated') {
    return null;
  }

  const { user } = session;

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 px-4 py-10">
      <Card className="w-full">
        <CardHeader>
          <CardTitle>Sessão ativa</CardTitle>
          <CardDescription>
            Você entrou como gestor de {user.organization.name}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p>
            <span className="text-muted-foreground">Nome: </span>
            {user.name}
          </p>
          <p>
            <span className="text-muted-foreground">E-mail: </span>
            {user.email}
          </p>
          <p>
            <span className="text-muted-foreground">Papel: </span>
            Gestor
          </p>
          <p>
            <span className="text-muted-foreground">Organização: </span>
            {user.organization.name} ({user.organization.slug})
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
