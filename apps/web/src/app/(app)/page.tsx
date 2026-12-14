import Link from 'next/link';
import { dashboardSummarySchema } from '@expenseapp/shared';
import { AppMain } from '@/app/(app)/app-main';
import { LoadError } from '@/components/load-error';
import { buttonVariants } from '@/components/ui/button';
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
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

function currentMonthLabel(now = new Date()): string {
  const label = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo',
  }).format(now);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function loadErrorCopy(reason: 'unauthorized' | 'unavailable'): string {
  if (reason === 'unavailable') {
    return 'A API não respondeu com o resumo do mês. Tente novamente em instantes.';
  }
  return 'A sessão não autorizou a leitura do resumo. Atualize a página ou entre de novo.';
}

function BudgetMeter({
  spentCents,
  monthlyBudgetCents,
}: {
  spentCents: number;
  monthlyBudgetCents: number | null;
}) {
  const spentLabel = formatBrlFromCents(spentCents);

  if (monthlyBudgetCents === null) {
    return (
      <p className="text-sm text-muted-foreground">
        {spentLabel} no mês · Sem orçamento mensal
      </p>
    );
  }

  if (monthlyBudgetCents <= 0) {
    return <p className="text-sm text-muted-foreground">{spentLabel} no mês</p>;
  }

  const percent = Math.round((spentCents / monthlyBudgetCents) * 100);
  const width = Math.min(percent, 100);
  const over = spentCents > monthlyBudgetCents;
  const budgetLabel = formatBrlFromCents(monthlyBudgetCents);
  const summary = `${spentLabel} de ${budgetLabel} (${percent}%)`;

  return (
    <div className="flex flex-col gap-1.5">
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
        aria-valuetext={summary}
      >
        <div
          className={cn(
            'h-full rounded-full',
            over ? 'bg-destructive' : 'bg-primary',
          )}
          style={{ width: `${width}%` }}
        />
      </div>
      <p
        className={cn(
          'text-sm',
          over ? 'text-destructive' : 'text-muted-foreground',
        )}
      >
        {summary}
      </p>
    </div>
  );
}

export default async function HomePage() {
  const session = await getSession();
  if (session.status !== 'authenticated') {
    return null;
  }

  const summary = await loadAuthorized(
    '/dashboard/summary',
    dashboardSummarySchema,
  );
  if (!summary.ok) {
    return (
      <AppMain>
        <LoadError
          title="Não foi possível carregar o dashboard"
          description={loadErrorCopy(summary.reason)}
        />
      </AppMain>
    );
  }

  const data = summary.data;
  const kpis = [
    { label: 'Pendente', value: formatBrlFromCents(data.pendingCents) },
    {
      label: 'Aprovado a pagar',
      value: formatBrlFromCents(data.approvedCents),
    },
    { label: 'Pago no mês', value: formatBrlFromCents(data.paidCents) },
    {
      label: 'Quantidade pendente',
      value: new Intl.NumberFormat('pt-BR').format(data.pendingCount),
    },
  ] as const;

  return (
    <AppMain>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-xl font-medium">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Totais de {currentMonthLabel()} · {session.user.organization.name}
          </p>
        </div>
        <Link
          href="/expenses?status=PENDING"
          className={buttonVariants({ variant: 'outline' })}
        >
          Despesas pendentes
        </Link>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <Card key={kpi.label}>
            <CardHeader>
              <CardDescription>{kpi.label}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">
                {kpi.value}
              </CardTitle>
            </CardHeader>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Orçamento por centro de custo</CardTitle>
          <CardDescription>
            Gasto no mês (aprovado e pago) frente ao orçamento.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.byCostCenter.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum centro de custo ativo.
            </p>
          ) : (
            <ul className="flex flex-col gap-4">
              {data.byCostCenter.map((center) => (
                <li key={center.costCenterId}>
                  <p className="mb-1 font-medium">
                    {center.name}{' '}
                    <span className="font-mono text-xs font-normal text-muted-foreground">
                      {center.code}
                    </span>
                  </p>
                  <BudgetMeter
                    spentCents={center.spentCents}
                    monthlyBudgetCents={center.monthlyBudgetCents}
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </AppMain>
  );
}
