'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createCostCenterSchema } from '@expenseapp/shared';
import type { CreateCostCenterInput } from '@expenseapp/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, apiRequest } from '@/lib/api-client';
import { parseReaisToCents } from '@/lib/money';

const emptyValues: CreateCostCenterInput = {
  name: '',
  code: '',
  monthlyBudgetCents: null,
};

const fields = ['name', 'code', 'monthlyBudgetCents'] as const;

function applyApiDetails(
  details: unknown,
  setError: (
    field: (typeof fields)[number],
    error: { message: string },
  ) => void,
) {
  if (
    typeof details !== 'object' ||
    details === null ||
    !('fieldErrors' in details)
  ) {
    return;
  }

  const fieldErrors = details.fieldErrors;
  if (typeof fieldErrors !== 'object' || fieldErrors === null) {
    return;
  }

  const record = fieldErrors as Record<string, unknown>;
  for (const field of fields) {
    const messages = record[field];
    if (!Array.isArray(messages)) {
      continue;
    }
    const message = messages.find((item) => typeof item === 'string');
    if (typeof message === 'string') {
      setError(field, { message });
    }
  }
}

function FieldMessage({ message }: { message: string | undefined }) {
  if (!message) {
    return null;
  }
  return <p className="text-sm text-destructive">{message}</p>;
}

export function CreateCostCenterDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [budgetText, setBudgetText] = useState('');
  const form = useForm<CreateCostCenterInput>({
    resolver: zodResolver(createCostCenterSchema),
    defaultValues: emptyValues,
  });

  function resetForm() {
    form.reset(emptyValues);
    setBudgetText('');
  }

  function handleOpenChange(next: boolean) {
    if (pending && !next) {
      return;
    }
    setOpen(next);
    if (!next) {
      resetForm();
    }
  }

  async function createCenter(values: CreateCostCenterInput) {
    setPending(true);
    try {
      await apiRequest('/api/cost-centers', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      toast.success('Centro de custo criado.');
      resetForm();
      setOpen(false);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError) {
        applyApiDetails(error.details, form.setError);
        if (error.code === 'COST_CENTER_CODE_EXISTS') {
          form.setError('code', { message: error.message });
        }
        toast.error(error.message);
        return;
      }
      toast.error('Não foi possível criar o centro de custo.');
    } finally {
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedBudget = parseReaisToCents(budgetText);
    if (!parsedBudget.ok) {
      form.setError('monthlyBudgetCents', { message: parsedBudget.message });
      void form.trigger(['name', 'code']);
      return;
    }

    form.clearErrors('monthlyBudgetCents');
    form.setValue('monthlyBudgetCents', parsedBudget.cents);
    void form.handleSubmit((values) => {
      void createCenter(values);
    })(event);
  }

  const errors = form.formState.errors;

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      disablePointerDismissal={pending}
    >
      <DialogTrigger className={buttonVariants()}>
        Novo centro de custo
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Novo centro de custo</DialogTitle>
          <DialogDescription>
            O centro fica disponível só para a sua organização.
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" noValidate onSubmit={onSubmit}>
          <div className="flex flex-col gap-2">
            <Label htmlFor="cost-center-name">Nome</Label>
            <Input
              id="cost-center-name"
              autoComplete="off"
              disabled={pending}
              maxLength={120}
              aria-invalid={errors.name ? true : undefined}
              {...form.register('name')}
            />
            <FieldMessage message={errors.name?.message} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="cost-center-code">Código</Label>
            <Input
              id="cost-center-code"
              autoCapitalize="characters"
              autoComplete="off"
              disabled={pending}
              maxLength={32}
              spellCheck={false}
              aria-invalid={errors.code ? true : undefined}
              {...form.register('code')}
            />
            <FieldMessage message={errors.code?.message} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="cost-center-budget">
              Orçamento mensal (opcional)
            </Label>
            <Input
              id="cost-center-budget"
              inputMode="decimal"
              autoComplete="off"
              disabled={pending}
              placeholder="1.500,00"
              aria-invalid={errors.monthlyBudgetCents ? true : undefined}
              value={budgetText}
              onChange={(event) => {
                setBudgetText(event.target.value);
                if (errors.monthlyBudgetCents) {
                  form.clearErrors('monthlyBudgetCents');
                }
              }}
            />
            <p className="text-sm text-muted-foreground">
              Em reais. Ex.: 1.500,00. Deixe em branco se não houver teto.
            </p>
            <FieldMessage message={errors.monthlyBudgetCents?.message} />
          </div>
          <DialogFooter>
            <DialogClose
              className={buttonVariants({ variant: 'outline' })}
              disabled={pending}
            >
              Cancelar
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Criando…' : 'Criar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
