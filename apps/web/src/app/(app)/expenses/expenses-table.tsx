'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  EXPENSE_SEARCH_MAX_LENGTH,
  EXPENSE_STATUSES,
  expenseStatusSchema,
  paginatedExpensesSchema,
} from '@expenseapp/shared';
import type {
  CostCenterDTO,
  ExpenseCostCenterSummary,
  ExpenseStatus,
  ListExpensesQuery,
  PaginatedExpensesDTO,
} from '@expenseapp/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import {
  hasActiveExpenseFilters,
  serializeExportQuery,
  serializeListQuery,
  toExportQuery,
  toListQuery,
} from '@/app/(app)/expenses/expense-filters';
import type { ExpenseListFilters } from '@/app/(app)/expenses/expense-filters';
import { ExpenseReviewSheet } from '@/app/(app)/expenses/expense-review-sheet';
import {
  EXPENSE_CATEGORY_LABEL,
  EXPENSE_STATUS_LABEL,
} from '@/app/(app)/expenses/expense-labels';
import { useExpenseFiltersSync } from '@/app/(app)/expenses/use-expense-filters-sync';
import { LoadError } from '@/components/load-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiError, apiRequest, UNAUTHORIZED_EVENT } from '@/lib/api-client';
import { formatBrlFromCents } from '@/lib/money';

const EXPORT_CSV_FILENAME = 'despesas.csv';
const EXPORT_CSV_REQUEST_TIMEOUT_MS = 10_000;
const EXPORT_CSV_REVOKE_DELAY_MS = 100;
const EXPORT_CSV_ERROR_FALLBACK =
  'Não foi possível exportar as despesas. Tente novamente em instantes.';

/**
 * Baixa o CSV via fetch same-origin, confere status, content-type e BOM
 * antes de disparar o download — assim um erro do BFF nunca é salvo como
 * "despesas.csv".
 */
async function downloadExportCsv(href: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(href, {
      signal: AbortSignal.timeout(EXPORT_CSV_REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new Error('API indisponível.');
  }

  if (response.status === 401) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }

  const contentType = (
    response.headers.get('content-type') ?? ''
  ).toLowerCase();
  if (!response.ok || !contentType.includes('text/csv')) {
    throw new Error(await exportErrorMessage(response));
  }

  // Lê os bytes brutos: text()/UTF-8 decode removeria o BOM da checagem.
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (
    bytes.length < 3 ||
    bytes[0] !== 0xef ||
    bytes[1] !== 0xbb ||
    bytes[2] !== 0xbf
  ) {
    throw new Error(EXPORT_CSV_ERROR_FALLBACK);
  }

  const blob = new Blob([bytes], { type: 'text/csv; charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = EXPORT_CSV_FILENAME;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoga depois do clique: no Safari a revogação síncrona pode cancelar
  // o download antes de o browser consumir o blob.
  setTimeout(() => URL.revokeObjectURL(url), EXPORT_CSV_REVOKE_DELAY_MS);
}

async function exportErrorMessage(response: Response): Promise<string> {
  if (response.status === 401) {
    return 'A sessão expirou. Entre de novo para continuar.';
  }
  const body: unknown = await response.json().catch(() => null);
  const message = (body as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message.trim() !== ''
    ? message
    : EXPORT_CSV_ERROR_FALLBACK;
}

const expenseDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Sao_Paulo',
});

const integerFormatter = new Intl.NumberFormat('pt-BR');

const STATUS_BADGE_VARIANT = {
  PENDING: 'secondary',
  APPROVED: 'default',
  REJECTED: 'destructive',
  PAID: 'outline',
} as const satisfies Record<
  ExpenseStatus,
  'default' | 'secondary' | 'destructive' | 'outline'
>;

const uuidSchema = z.string().uuid();

type ExpensesTableProps = {
  costCenters: CostCenterDTO[];
  costCentersError: 'unauthorized' | 'unavailable' | null;
};

function expenseCountLabel(total: number): string {
  const formatted = integerFormatter.format(total);
  return total === 1 ? `${formatted} despesa` : `${formatted} despesas`;
}

function formatExpenseDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return expenseDateFormatter.format(date);
}

function expenseRangeLabel(meta: {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}): string {
  if (meta.total === 0) {
    return '0 de 0';
  }
  const lastPage = Math.max(meta.totalPages, 1);
  const page = Math.min(Math.max(meta.page, 1), lastPage);
  const start = (page - 1) * meta.limit + 1;
  const end = Math.min(page * meta.limit, meta.total);
  return `${integerFormatter.format(start)}–${integerFormatter.format(end)} de ${integerFormatter.format(meta.total)}`;
}

export function shouldRetryExpenses(
  failureCount: number,
  error: unknown,
): boolean {
  if (error instanceof ApiError && error.status < 500) {
    return false;
  }
  return failureCount < 1;
}

function listErrorDescription(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'A sessão expirou. Entre de novo para continuar.';
    }
    return error.message;
  }
  return 'Não foi possível carregar as despesas. Tente novamente em instantes.';
}

function emptyMessage(filters: ExpenseListFilters): string {
  if (filters.page > 1) {
    return 'Não há despesas nesta página.';
  }
  if (hasActiveExpenseFilters(filters)) {
    return 'Nenhuma despesa encontrada para esses filtros. Ajuste o status, o centro de custo ou a busca.';
  }
  return 'Ainda não há despesas nesta organização.';
}

function costCentersNote(
  reason: ExpensesTableProps['costCentersError'],
): string | null {
  if (reason === 'unavailable') {
    return 'Não foi possível carregar os centros de custo. A lista segue disponível, mas os nomes podem ficar incompletos.';
  }
  if (reason === 'unauthorized') {
    return 'A sessão não autorizou a leitura dos centros de custo.';
  }
  return null;
}

async function fetchExpenses(
  query: ListExpensesQuery,
): Promise<PaginatedExpensesDTO> {
  const body: unknown = await apiRequest<unknown>(
    `/api/expenses?${serializeListQuery(query)}`,
  );
  const parsed = paginatedExpensesSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      502,
      'INVALID_API_RESPONSE',
      'A API retornou uma resposta inválida.',
    );
  }
  return parsed.data;
}

function statusLabel(value: unknown): string {
  const parsed = expenseStatusSchema.safeParse(value);
  return parsed.success ? EXPENSE_STATUS_LABEL[parsed.data] : 'Todos os status';
}

function costCenterLabel(center: ExpenseCostCenterSummary): string {
  const label = `${center.name} (${center.code})`;
  return center.active ? label : `${label} · Inativo`;
}

export function ExpensesTable({
  costCenters,
  costCentersError,
}: ExpensesTableProps) {
  const {
    filters,
    searchDraft,
    setSearchDraft,
    applyFilters,
    clearFilters,
    goToPage,
  } = useExpenseFiltersSync();
  const [reviewExpenseId, setReviewExpenseId] = useState<string | null>(null);

  const sortedCenters = useMemo(
    () =>
      [...costCenters].sort((left, right) =>
        left.name.localeCompare(right.name, 'pt-BR'),
      ),
    [costCenters],
  );

  const listQuery = toListQuery(filters);
  const exportQuery = serializeExportQuery(toExportQuery(filters));
  const exportHref = `/api/expenses/export${exportQuery ? `?${exportQuery}` : ''}`;
  const exportLockRef = useRef(false);
  const [exportPending, setExportPending] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function handleExportCsv() {
    if (exportLockRef.current) {
      return;
    }
    exportLockRef.current = true;
    setExportPending(true);
    setExportError(null);
    try {
      await downloadExportCsv(exportHref);
    } catch (error) {
      setExportError(
        error instanceof Error && error.message
          ? error.message
          : EXPORT_CSV_ERROR_FALLBACK,
      );
    } finally {
      exportLockRef.current = false;
      setExportPending(false);
    }
  }

  const expensesQuery = useQuery({
    queryKey: ['expenses', serializeListQuery(listQuery)],
    queryFn: () => fetchExpenses(listQuery),
    placeholderData: keepPreviousData,
    retry: shouldRetryExpenses,
  });

  const note = expensesQuery.isError ? null : costCentersNote(costCentersError);
  const showInitialLoading =
    expensesQuery.isPending && !expensesQuery.isPlaceholderData;
  const rows = expensesQuery.data?.data ?? [];
  const centerById = useMemo(() => {
    const map = new Map<string, ExpenseCostCenterSummary>();
    for (const center of costCenters) {
      map.set(center.id, center);
    }
    for (const expense of rows) {
      if (!map.has(expense.costCenter.id)) {
        map.set(expense.costCenter.id, expense.costCenter);
      }
    }
    return map;
  }, [costCenters, rows]);
  const orphanCostCenterId =
    filters.costCenterId &&
    !sortedCenters.some((center) => center.id === filters.costCenterId)
      ? filters.costCenterId
      : null;
  const orphanCenter = orphanCostCenterId
    ? centerById.get(orphanCostCenterId)
    : undefined;
  const unknownCenterLabel =
    costCentersError === null
      ? 'Centro indisponível'
      : 'Centro de custo não carregado';
  const totalPages = expensesQuery.data?.meta.totalPages ?? 0;
  const pageCount = Math.max(totalPages, 1);
  const shownPage = expensesQuery.data?.meta.page ?? filters.page;
  const rangeLabel = expensesQuery.data
    ? expenseRangeLabel(expensesQuery.data.meta)
    : '';
  const pagingLocked = !expensesQuery.data || expensesQuery.isPlaceholderData;

  useEffect(() => {
    if (!expensesQuery.data || expensesQuery.isPlaceholderData) {
      return;
    }
    const lastPage = Math.max(expensesQuery.data.meta.totalPages, 1);
    if (filters.page > lastPage) {
      applyFilters({ page: lastPage }, 'replace');
    }
  }, [
    expensesQuery.data,
    expensesQuery.isPlaceholderData,
    filters.page,
    applyFilters,
  ]);

  const canPrevious = filters.page > 1 && !pagingLocked;
  const canNext = totalPages > 0 && filters.page < totalPages && !pagingLocked;

  return (
    <div className="flex flex-col gap-4">
      {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}

      <div className="flex flex-col gap-2">
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={exportPending}
            onClick={() => {
              void handleExportCsv();
            }}
          >
            {exportPending ? 'Exportando…' : 'Exportar CSV'}
          </Button>
        </div>
        {exportError ? (
          <p role="alert" className="text-right text-sm text-destructive">
            {exportError}
          </p>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="expense-status">Status</Label>
          <Select
            value={filters.status ?? null}
            onValueChange={(value) => {
              applyFilters(
                {
                  status: expenseStatusSchema.safeParse(value).data,
                  page: 1,
                },
                'push',
              );
            }}
          >
            <SelectTrigger id="expense-status" className="w-full">
              <SelectValue>{statusLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectItem value={null}>Todos os status</SelectItem>
              {EXPENSE_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {EXPENSE_STATUS_LABEL[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="expense-cost-center">Centro de custo</Label>
          <Select
            value={filters.costCenterId ?? null}
            onValueChange={(value) => {
              applyFilters(
                {
                  costCenterId: uuidSchema.safeParse(value).data,
                  page: 1,
                },
                'push',
              );
            }}
          >
            <SelectTrigger id="expense-cost-center" className="w-full">
              <SelectValue>
                {(value: unknown) => {
                  if (typeof value !== 'string') {
                    return 'Todos os centros';
                  }
                  const center = centerById.get(value);
                  return center ? costCenterLabel(center) : unknownCenterLabel;
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectItem value={null}>Todos os centros</SelectItem>
              {orphanCostCenterId ? (
                <SelectItem value={orphanCostCenterId}>
                  {orphanCenter
                    ? costCenterLabel(orphanCenter)
                    : unknownCenterLabel}
                </SelectItem>
              ) : null}
              {sortedCenters.map((center) => (
                <SelectItem key={center.id} value={center.id}>
                  {center.name} ({center.code})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="expense-search">Busca</Label>
          <Input
            id="expense-search"
            type="search"
            value={searchDraft}
            placeholder="Título ou descrição"
            autoComplete="off"
            maxLength={EXPENSE_SEARCH_MAX_LENGTH}
            onChange={(event) => {
              setSearchDraft(
                event.target.value.slice(0, EXPENSE_SEARCH_MAX_LENGTH),
              );
            }}
          />
        </div>
      </div>

      {hasActiveExpenseFilters(filters) ? (
        <div className="flex justify-end">
          <Button type="button" variant="ghost" onClick={clearFilters}>
            Limpar filtros
          </Button>
        </div>
      ) : null}

      {showInitialLoading ? (
        <div
          className="h-64 animate-pulse rounded-xl bg-muted"
          role="status"
          aria-live="polite"
        >
          <span className="sr-only">Carregando despesas.</span>
        </div>
      ) : null}

      {expensesQuery.isError ? (
        <LoadError
          title="Não foi possível carregar as despesas"
          description={listErrorDescription(expensesQuery.error)}
          onRetry={() => {
            void expensesQuery.refetch();
          }}
        />
      ) : null}

      {expensesQuery.data && !expensesQuery.isError ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {expenseCountLabel(expensesQuery.data.meta.total)}
            </CardTitle>
            <CardDescription>
              <span>{rangeLabel}</span>
              {' · '}
              {expensesQuery.isFetching
                ? 'Atualizando a lista.'
                : `Página ${shownPage} de ${pageCount}.`}{' '}
              Ordenadas pelo lançamento mais recente.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {emptyMessage(filters)}
              </p>
            ) : (
              <Table
                className="min-w-[960px]"
                aria-busy={expensesQuery.isFetching}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Título</TableHead>
                    <TableHead scope="col">Colaborador</TableHead>
                    <TableHead scope="col">Categoria</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    <TableHead scope="col" className="text-right">
                      Valor
                    </TableHead>
                    <TableHead scope="col">Data da despesa</TableHead>
                    <TableHead scope="col">Lançada em</TableHead>
                    <TableHead scope="col">Centro de custo</TableHead>
                    <TableHead scope="col">
                      <span className="sr-only">Ações</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody
                  className={
                    expensesQuery.isPlaceholderData
                      ? 'opacity-60 transition-opacity'
                      : undefined
                  }
                >
                  {rows.map((expense) => {
                    const description = expense.description?.trim();
                    return (
                      <TableRow key={expense.id}>
                        <TableCell className="max-w-64 whitespace-normal font-medium">
                          <span className="line-clamp-2" title={expense.title}>
                            {expense.title}
                          </span>
                          {description ? (
                            <span
                              className="mt-1 line-clamp-2 block text-xs font-normal text-muted-foreground"
                              title={description}
                            >
                              {description}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <span className="block">{expense.user.name}</span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {expense.user.email}
                          </span>
                        </TableCell>
                        <TableCell>
                          {EXPENSE_CATEGORY_LABEL[expense.category]}
                        </TableCell>
                        <TableCell>
                          <Badge variant={STATUS_BADGE_VARIANT[expense.status]}>
                            {EXPENSE_STATUS_LABEL[expense.status]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatBrlFromCents(expense.amountCents)}
                        </TableCell>
                        <TableCell>
                          {formatExpenseDate(expense.expenseDate)}
                        </TableCell>
                        <TableCell>
                          {formatExpenseDate(expense.createdAt)}
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <span className="flex flex-wrap items-center gap-2">
                            <span>{expense.costCenter.name}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {expense.costCenter.code}
                            </span>
                            {expense.costCenter.active ? null : (
                              <Badge variant="outline">Inativo</Badge>
                            )}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Conferir ${expense.title}`}
                            onClick={() => {
                              setReviewExpenseId(expense.id);
                            }}
                          >
                            Conferir
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
          <CardFooter className="flex-wrap justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              <span>{rangeLabel}</span>
              {` · Página ${shownPage} de ${pageCount}`}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!canPrevious}
                onClick={() => {
                  goToPage(-1, expensesQuery.data?.meta.totalPages ?? 0);
                }}
              >
                Anterior
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!canNext}
                onClick={() => {
                  goToPage(1, expensesQuery.data?.meta.totalPages ?? 0);
                }}
              >
                Próxima
              </Button>
            </div>
          </CardFooter>
        </Card>
      ) : null}

      <ExpenseReviewSheet
        key={reviewExpenseId ?? 'closed'}
        expenseId={reviewExpenseId}
        onClose={() => {
          setReviewExpenseId(null);
        }}
      />
    </div>
  );
}
