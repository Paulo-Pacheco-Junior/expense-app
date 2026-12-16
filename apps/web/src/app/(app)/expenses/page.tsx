import { costCenterSchema } from '@expenseapp/shared';
import { Suspense } from 'react';
import { z } from 'zod';
import { AppMain } from '@/app/(app)/app-main';
import { ExpensesTable } from '@/app/(app)/expenses/expenses-table';
import { loadAuthorized } from '@/lib/authorized-fetch';
import { getSession } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

function ExpensesFallback() {
  return (
    <div className="flex flex-col gap-3" role="status" aria-live="polite">
      <span className="sr-only">Carregando despesas.</span>
      <div className="h-24 animate-pulse rounded-xl bg-muted" />
      <div className="h-64 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

export default async function ExpensesPage() {
  const session = await getSession();
  if (session.status !== 'authenticated') {
    return null;
  }

  const centers = await loadAuthorized(
    '/cost-centers',
    z.array(costCenterSchema),
  );

  return (
    <AppMain>
      <div>
        <h1 className="font-heading text-xl font-medium">Despesas</h1>
        <p className="text-sm text-muted-foreground">
          Despesas de {session.user.organization.name}
        </p>
      </div>
      <Suspense fallback={<ExpensesFallback />}>
        <ExpensesTable
          costCenters={centers.ok ? centers.data : []}
          costCentersError={centers.ok ? null : centers.reason}
        />
      </Suspense>
    </AppMain>
  );
}
