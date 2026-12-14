import { costCenterSchema } from '@expenseapp/shared';
import { z } from 'zod';
import { AppMain } from '@/app/(app)/app-main';
import { CreateCostCenterDialog } from '@/app/(app)/cost-centers/create-cost-center-dialog';
import { LoadError } from '@/components/load-error';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { loadAuthorized } from '@/lib/authorized-fetch';
import { getSession } from '@/lib/auth-server';
import { formatBrlFromCents } from '@/lib/money';

export const dynamic = 'force-dynamic';

const costCenterListSchema = z.array(costCenterSchema);

function loadErrorCopy(reason: 'unauthorized' | 'unavailable'): string {
  if (reason === 'unavailable') {
    return 'A API não respondeu com os centros de custo. Tente novamente em instantes.';
  }
  return 'A sessão não autorizou a leitura dos centros. Atualize a página ou entre de novo.';
}

export default async function CostCentersPage() {
  const session = await getSession();
  if (session.status !== 'authenticated') {
    return null;
  }

  const list = await loadAuthorized('/cost-centers', costCenterListSchema);

  return (
    <AppMain>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-xl font-medium">Centros de custo</h1>
          <p className="text-sm text-muted-foreground">
            Centros ativos de {session.user.organization.name}
          </p>
        </div>
        <CreateCostCenterDialog />
      </div>

      {!list.ok ? (
        <LoadError
          title="Não foi possível carregar os centros de custo"
          description={loadErrorCopy(list.reason)}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Centros ativos</CardTitle>
            <CardDescription>
              {list.data.length === 0
                ? 'Nenhum centro de custo cadastrado.'
                : `${list.data.length} ${list.data.length === 1 ? 'centro' : 'centros'}`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {list.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Crie o primeiro centro para classificar despesas.
              </p>
            ) : (
              <ul className="divide-y">
                {list.data.map((center) => (
                  <li
                    key={center.id}
                    className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{center.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {center.code}
                      </p>
                    </div>
                    <p className="text-sm text-muted-foreground sm:text-right">
                      {center.monthlyBudgetCents === null
                        ? 'Sem orçamento mensal'
                        : `Orçamento ${formatBrlFromCents(center.monthlyBudgetCents)}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </AppMain>
  );
}
