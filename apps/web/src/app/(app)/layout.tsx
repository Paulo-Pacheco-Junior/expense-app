import { redirect } from 'next/navigation';
import { AppHeader } from '@/app/(app)/app-header';
import { ApiUnavailable } from '@/components/api-unavailable';
import { AuthProvider } from '@/components/auth-provider';
import { getSession } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  switch (session.status) {
    case 'anonymous':
      redirect('/login');
      break;
    case 'unavailable':
      return <ApiUnavailable />;
    case 'authenticated':
      return (
        <AuthProvider
          user={session.user}
          expiresAt={session.expiresAt}
          expiresIn={session.expiresIn}
        >
          <AppHeader />
          {children}
        </AuthProvider>
      );
    default: {
      const unreachable: never = session;
      return unreachable;
    }
  }
}
