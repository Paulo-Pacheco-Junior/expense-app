import { createHash } from 'node:crypto';
import type { CreateExpenseInput } from '@expenseapp/shared';
import { toCivilNoonUtc } from '../time/civil-date.js';

export function canonicalizeExpenseInput(input: CreateExpenseInput): string {
  const canonical = {
    amountCents: input.amountCents,
    category: input.category,
    costCenterId: input.costCenterId,
    description: input.description ?? null,
    expenseDate: toCivilNoonUtc(input.expenseDate).toISOString(),
    receiptUrl: input.receiptUrl,
    title: input.title,
  };

  return JSON.stringify(canonical);
}

export function hashExpenseInput(input: CreateExpenseInput): string {
  return createHash('sha256')
    .update(canonicalizeExpenseInput(input))
    .digest('hex');
}
