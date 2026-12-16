'use client';

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  allowedReceiptPathname,
  expenseDetailSchema,
  rejectExpenseSchema,
} from '@expenseapp/shared';
import type { ExpenseDetailDTO, RejectExpenseInput } from '@expenseapp/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  AUDIT_ACTION_LABEL,
  EXPENSE_CATEGORY_LABEL,
  EXPENSE_STATUS_LABEL,
} from '@/app/(app)/expenses/expense-labels';
import { LoadError } from '@/components/load-error';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { ApiError, apiRequest } from '@/lib/api-client';
import { formatBrlFromCents } from '@/lib/money';

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Sao_Paulo',
});

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
});

type ExpenseReviewAction = 'approve' | 'reject' | 'pay';

type ExpenseReviewSheetProps = {
  expenseId: string | null;
  onClose: () => void;
};

const RECEIPT_ZOOM_MAX_INDEX = 8;

type ReceiptZoomDialogProps = {
  receipt: string;
  alt: string;
  onClose: () => void;
};

function ReceiptZoomDialog({ receipt, alt, onClose }: ReceiptZoomDialogProps) {
  const [zoomIndex, setZoomIndex] = useState(0);
  const zoomPercent = 100 + zoomIndex * 25;
  const scale = 1 + zoomIndex * 0.25;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          forceRender
          data-slot="receipt-zoom-backdrop"
          className="fixed inset-0 z-[55] bg-black/10 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
        />
      </DialogPrimitive.Portal>
      <DialogContent className="z-[60] sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Comprovante ampliado</DialogTitle>
          <DialogDescription>
            Ajuste o zoom para conferir os detalhes do comprovante.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={zoomIndex <= 0}
            onClick={() => {
              setZoomIndex((current) => Math.max(0, current - 1));
            }}
          >
            Diminuir zoom
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={zoomIndex >= RECEIPT_ZOOM_MAX_INDEX}
            onClick={() => {
              setZoomIndex((current) =>
                Math.min(RECEIPT_ZOOM_MAX_INDEX, current + 1),
              );
            }}
          >
            Aumentar zoom
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={zoomIndex <= 0}
            onClick={() => {
              setZoomIndex(0);
            }}
          >
            Tamanho original
          </Button>
          <span aria-live="polite" className="text-sm font-medium">
            {zoomPercent}%
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-auto rounded-lg border bg-muted/30 p-4">
          <img
            src={receipt}
            alt={alt}
            className="mx-auto block h-auto max-w-full"
            style={{ transform: `scale(${scale})`, transformOrigin: 'center' }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date);
}

/**
 * Valida o pathname do receiptUrl com o helper compartilhado e devolve a rota
 * same-origin autorizada por despesa. A autorização real — organização do JWT
 * e, para EMPLOYEE, a própria despesa — é feita pela API em
 * GET /api/v1/expenses/:id/receipt, nunca pelo caminho do arquivo.
 */
function receiptSource(expenseId: string, receiptUrl: string): string | null {
  if (!allowedReceiptPathname(receiptUrl)) {
    return null;
  }

  return `/api/expenses/${expenseId}/receipt`;
}

async function fetchExpenseDetail(id: string): Promise<ExpenseDetailDTO> {
  const body: unknown = await apiRequest<unknown>(`/api/expenses/${id}`);
  const parsed = expenseDetailSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      502,
      'INVALID_API_RESPONSE',
      'A API retornou uma resposta inválida.',
    );
  }
  return parsed.data;
}

function mutationErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return 'Não foi possível atualizar a despesa. Tente novamente.';
}

export function ExpenseReviewSheet({
  expenseId,
  onClose,
}: ExpenseReviewSheetProps) {
  const queryClient = useQueryClient();
  const [pendingAction, setPendingAction] =
    useState<ExpenseReviewAction | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [receiptFailed, setReceiptFailed] = useState(false);
  const rejectionForm = useForm<RejectExpenseInput>({
    resolver: zodResolver(rejectExpenseSchema),
    defaultValues: { reason: '' },
  });

  const detailQuery = useQuery({
    queryKey: ['expense', expenseId],
    queryFn: () => fetchExpenseDetail(expenseId as string),
    enabled: expenseId !== null,
    retry: (failureCount, error) => {
      if (error instanceof ApiError && error.status < 500) {
        return false;
      }
      return failureCount < 1;
    },
  });

  const detail = detailQuery.data;
  const receipt = detail ? receiptSource(detail.id, detail.receiptUrl) : null;
  const pending = pendingAction !== null;

  async function refreshExpenseData(id: string) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['expenses'] }),
      queryClient.invalidateQueries({ queryKey: ['expense', id] }),
    ]);
  }

  async function mutate(action: ExpenseReviewAction, reason?: string) {
    if (!expenseId || pendingAction) {
      return;
    }
    setPendingAction(action);
    setMutationError(null);
    try {
      await apiRequest(`/api/expenses/${expenseId}/${action}`, {
        method: 'PATCH',
        body: action === 'reject' ? JSON.stringify({ reason }) : undefined,
      });
      await refreshExpenseData(expenseId);
      if (action === 'reject') {
        rejectionForm.reset();
        setRejecting(false);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        await refreshExpenseData(expenseId);
      }
      setMutationError(mutationErrorMessage(error));
    } finally {
      setPendingAction(null);
    }
  }

  const submitRejection = rejectionForm.handleSubmit((values) =>
    mutate('reject', values.reason),
  );

  return (
    <Dialog
      open={expenseId !== null}
      onOpenChange={(open) => {
        if (!open && !pending) {
          onClose();
        }
      }}
      disablePointerDismissal={pending}
    >
      <DialogContent className="top-0 right-0 bottom-0 left-auto h-dvh max-h-dvh w-full max-w-full translate-x-0 translate-y-0 rounded-none sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{detail?.title ?? 'Conferência da despesa'}</DialogTitle>
          <DialogDescription>
            Confira o comprovante e o histórico antes de atualizar a despesa.
          </DialogDescription>
        </DialogHeader>

        {detailQuery.isPending ? (
          <div className="flex flex-col gap-3" role="status">
            <span className="sr-only">Carregando despesa.</span>
            <div className="h-24 animate-pulse rounded-xl bg-muted" />
            <div className="h-64 animate-pulse rounded-xl bg-muted" />
          </div>
        ) : null}

        {detailQuery.isError ? (
          <LoadError
            title="Não foi possível carregar a despesa"
            description={mutationErrorMessage(detailQuery.error)}
            onRetry={() => {
              void detailQuery.refetch();
            }}
          />
        ) : null}

        {detail ? (
          <div className="flex flex-col gap-6 pb-4">
            <section aria-label="Dados da despesa" className="grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Badge>{EXPENSE_STATUS_LABEL[detail.status]}</Badge>
                <span className="font-heading text-xl font-medium">
                  {formatBrlFromCents(detail.amountCents)}
                </span>
              </div>
              <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Categoria</dt>
                  <dd>{EXPENSE_CATEGORY_LABEL[detail.category]}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Data da despesa</dt>
                  <dd>{formatDate(detail.expenseDate)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Colaborador</dt>
                  <dd>
                    {detail.user.name} · {detail.user.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Centro de custo</dt>
                  <dd>
                    {detail.costCenter.name} ({detail.costCenter.code})
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Lançada em</dt>
                  <dd>{formatDateTime(detail.createdAt)}</dd>
                </div>
              </dl>
              {detail.description ? (
                <div className="text-sm">
                  <span className="text-muted-foreground">Descrição</span>
                  <p>{detail.description}</p>
                </div>
              ) : null}
              {detail.rejectionReason ? (
                <div className="rounded-lg bg-destructive/10 p-3 text-sm">
                  <span className="font-medium">Motivo da rejeição</span>
                  <p>{detail.rejectionReason}</p>
                </div>
              ) : null}
            </section>

            <section aria-label="Comprovante" className="flex flex-col gap-3">
              <h2 className="font-heading text-base font-medium">
                Comprovante
              </h2>
              {receipt && !receiptFailed ? (
                <>
                  <img
                    src={receipt}
                    alt={`Comprovante da despesa ${detail.title}`}
                    className="max-h-96 w-full rounded-lg border object-contain"
                    onError={() => {
                      setReceiptFailed(true);
                    }}
                  />
                  <a
                    href={receipt}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({ variant: 'outline' })}
                  >
                    Abrir comprovante em tela cheia
                  </a>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      setZoomOpen(true);
                    }}
                  >
                    Ampliar comprovante
                  </Button>
                  {zoomOpen ? (
                    <ReceiptZoomDialog
                      receipt={receipt}
                      alt={`Comprovante da despesa ${detail.title}`}
                      onClose={() => {
                        setZoomOpen(false);
                      }}
                    />
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Comprovante indisponível.
                </p>
              )}
            </section>

            <section aria-label="Histórico de auditoria" className="grid gap-3">
              <h2 className="font-heading text-base font-medium">
                Histórico de auditoria
              </h2>
              <ol className="grid gap-4 border-l pl-4">
                {detail.auditLogs.map((log) => (
                  <li key={log.id} className="grid gap-1 text-sm">
                    <span className="font-medium">
                      {AUDIT_ACTION_LABEL[log.action]}
                    </span>
                    <span className="text-muted-foreground">
                      {formatDateTime(log.createdAt)} ·{' '}
                      {log.actor?.name ?? 'Usuário indisponível'}
                    </span>
                    <span>
                      {log.fromStatus
                        ? `${EXPENSE_STATUS_LABEL[log.fromStatus]} → `
                        : ''}
                      {EXPENSE_STATUS_LABEL[log.toStatus]}
                    </span>
                    {log.note ? <p>{log.note}</p> : null}
                  </li>
                ))}
              </ol>
            </section>

            {mutationError ? (
              <p role="alert" className="text-sm text-destructive">
                {mutationError}
              </p>
            ) : null}

            {detail.status === 'PENDING' ? (
              <section aria-label="Ações da despesa" className="grid gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      void mutate('approve');
                    }}
                  >
                    {pendingAction === 'approve' ? 'Aprovando…' : 'Aprovar'}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={pending}
                    onClick={() => {
                      setRejecting(true);
                      setMutationError(null);
                    }}
                  >
                    Rejeitar
                  </Button>
                </div>
                {rejecting ? (
                  <form
                    className="grid gap-2"
                    noValidate
                    onSubmit={submitRejection}
                  >
                    <Label htmlFor="expense-rejection-reason">
                      Motivo da rejeição
                    </Label>
                    <textarea
                      id="expense-rejection-reason"
                      required
                      minLength={5}
                      maxLength={500}
                      disabled={pending}
                      aria-invalid={
                        rejectionForm.formState.errors.reason ? true : undefined
                      }
                      className="min-h-28 w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                      {...rejectionForm.register('reason')}
                    />
                    {rejectionForm.formState.errors.reason ? (
                      <p role="alert" className="text-sm text-destructive">
                        {rejectionForm.formState.errors.reason.message}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="submit"
                        variant="destructive"
                        disabled={pending}
                      >
                        {pendingAction === 'reject'
                          ? 'Rejeitando…'
                          : 'Confirmar rejeição'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={pending}
                        onClick={() => {
                          setRejecting(false);
                          rejectionForm.reset();
                        }}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </form>
                ) : null}
              </section>
            ) : null}

            {detail.status === 'APPROVED' ? (
              <section aria-label="Ações da despesa">
                <Button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    void mutate('pay');
                  }}
                >
                  {pendingAction === 'pay'
                    ? 'Marcando como paga…'
                    : 'Marcar como paga'}
                </Button>
              </section>
            ) : null}

            {detail.status === 'REJECTED' || detail.status === 'PAID' ? (
              <p className="text-sm text-muted-foreground">
                Nenhuma transição disponível para esta despesa.
              </p>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
