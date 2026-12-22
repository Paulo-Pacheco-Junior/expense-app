import {
  EXPENSE_CATEGORIES,
  type CreateExpenseInput,
  type ExpenseCategory,
} from '@expenseapp/shared';
import type { OfflineExpenseDraft } from '@/core/offline/offlineQueue';
import { z } from 'zod';
import { isValidCivilDate, toExpenseDateUtcNoon } from '@/core/format/date';
import { parseBrlToCents } from '@/core/format/money';

/**
 * Formulário de nova despesa (`MOB-03`).
 *
 * Valores crus (texto) com validação alinhada ao contrato compartilhado:
 * a conversão para `amountCents`/`expenseDate` acontece apenas no mapper
 * `buildCreateExpenseInput`. O campo `receiptUri` é sincronizado com a
 * foto selecionada e nunca vai para o payload — o que trafega é o
 * `receiptUrl` devolvido pelo upload. `category` fica como `string`
 * (vazio = sem seleção); o mapper resolve o enum do contrato.
 */
export type CreateExpenseFormValues = {
  title: string;
  description: string;
  amountText: string;
  category: string;
  costCenterId: string;
  expenseDate: string;
  receiptUri: string;
};

const AMOUNT_REQUIRED_MESSAGE = 'Informe o valor da despesa.';
const AMOUNT_ZERO_MESSAGE = 'Valor deve ser maior que zero.';
const CATEGORY_REQUIRED_MESSAGE = 'Selecione uma categoria.';
const COST_CENTER_REQUIRED_MESSAGE = 'Selecione um centro de custo.';
const EXPENSE_DATE_INVALID_MESSAGE = 'Data da despesa inválida.';
export const EXPENSE_DATE_FUTURE_MESSAGE =
  'A data da despesa não pode ser futura.';
const RECEIPT_REQUIRED_MESSAGE = 'Anexe uma foto do comprovante.';

export const EXPENSE_TITLE_FIELD_LABEL = 'Título';
export const EXPENSE_DESCRIPTION_FIELD_LABEL = 'Descrição (opcional)';
export const EXPENSE_AMOUNT_FIELD_LABEL = 'Valor da despesa';
export const EXPENSE_CATEGORY_FIELD_LABEL = 'Categoria';
export const EXPENSE_COST_CENTER_FIELD_LABEL = 'Centro de custo';
export const EXPENSE_DATE_FIELD_LABEL = 'Data da despesa';
export const EXPENSE_RECEIPT_FIELD_LABEL = 'Comprovante';

function validateAmountText(value: string, ctx: z.RefinementCtx): void {
  const parsed = parseBrlToCents(value);
  if (!parsed.ok) {
    ctx.addIssue({ code: 'custom', message: parsed.message });
    return;
  }
  if (parsed.cents === null) {
    ctx.addIssue({ code: 'custom', message: AMOUNT_REQUIRED_MESSAGE });
    return;
  }
  if (parsed.cents <= 0) {
    ctx.addIssue({ code: 'custom', message: AMOUNT_ZERO_MESSAGE });
  }
}

function validateCategory(value: string, ctx: z.RefinementCtx): void {
  if (!EXPENSE_CATEGORIES.includes(value as ExpenseCategory)) {
    ctx.addIssue({ code: 'custom', message: CATEGORY_REQUIRED_MESSAGE });
  }
}

function validateCostCenterId(value: string, ctx: z.RefinementCtx): void {
  if (!value) {
    ctx.addIssue({ code: 'custom', message: COST_CENTER_REQUIRED_MESSAGE });
  }
}

function validateExpenseDate(
  value: string,
  todayCivilDate: string,
  ctx: z.RefinementCtx,
): void {
  if (!isValidCivilDate(value)) {
    ctx.addIssue({ code: 'custom', message: EXPENSE_DATE_INVALID_MESSAGE });
    return;
  }
  // Regra client-side: despesa é gasto já incorrido. A API ainda não
  // restringe datas futuras (lacuna documentada no README do mobile).
  if (value > todayCivilDate) {
    ctx.addIssue({ code: 'custom', message: EXPENSE_DATE_FUTURE_MESSAGE });
  }
}

/**
 * Schema do formulário. `todayCivilDate` (`YYYY-MM-DD`, fuso de São
 * Paulo) fixa o default de data e o limite de datas futuras.
 */
export function createExpenseFormSchema(todayCivilDate: string) {
  return z.object({
    title: z
      .string()
      .trim()
      .min(3, 'Título deve ter no mínimo 3 caracteres')
      .max(160, 'Título deve ter no máximo 160 caracteres'),
    description: z
      .string()
      .trim()
      .max(1000, 'Descrição deve ter no máximo 1000 caracteres'),
    amountText: z.string().superRefine(validateAmountText),
    category: z.string().superRefine(validateCategory),
    costCenterId: z.string().superRefine(validateCostCenterId),
    expenseDate: z
      .string()
      .superRefine((value, ctx) =>
        validateExpenseDate(value, todayCivilDate, ctx),
      ),
    receiptUri: z.string().min(1, RECEIPT_REQUIRED_MESSAGE),
  });
}

export function createExpenseFormDefaults(
  todayCivilDate: string,
): CreateExpenseFormValues {
  return {
    title: '',
    description: '',
    amountText: '',
    category: '',
    costCenterId: '',
    expenseDate: todayCivilDate,
    receiptUri: '',
  };
}

/**
 * Monta o payload de `POST /expenses` a partir dos valores válidos do
 * formulário e do `receiptUrl` devolvido pelo upload. Nunca inclui
 * `organizationId`/`userId` — o JWT resolve identidade na API.
 */
export function buildCreateExpenseInput(
  values: CreateExpenseFormValues,
  receiptUrl: string,
): CreateExpenseInput {
  return {
    ...buildOfflineExpenseDraft(values),
    expenseDate: toExpenseDateUtcNoon(values.expenseDate),
    receiptUrl,
  };
}

/**
 * Rascunho offline da despesa: mesmo payload de
 * `buildCreateExpenseInput`, sem `receiptUrl` (o drain só anexa a URL
 * depois de um upload bem-sucedido) e com `expenseDate` em ISO string
 * persistável.
 */
export function buildOfflineExpenseDraft(
  values: CreateExpenseFormValues,
): OfflineExpenseDraft {
  const amount = parseBrlToCents(values.amountText);
  if (!amount.ok || amount.cents === null || amount.cents <= 0) {
    throw new Error('buildOfflineExpenseDraft exige valores já validados.');
  }

  const description = values.description.trim();

  return {
    costCenterId: values.costCenterId,
    title: values.title.trim(),
    description: description ? description : null,
    amountCents: amount.cents,
    category: values.category as ExpenseCategory,
    expenseDate: toExpenseDateUtcNoon(values.expenseDate).toISOString(),
  };
}

/**
 * Fingerprint estável do payload final (incluindo `receiptUrl`): a mesma
 * submissão reutiliza a `Idempotency-Key`; qualquer campo editado (ou
 * foto nova com novo `receiptUrl`) gera chave nova no próximo submit.
 */
export function createPayloadFingerprint(input: CreateExpenseInput): string {
  return JSON.stringify(input);
}
