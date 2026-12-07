import { HttpStatus } from '@nestjs/common';
import type { ExpenseStatus } from '@expenseapp/shared';
import { AppError } from '../../common/errors/app.error.js';

export const VALID_TRANSITIONS: Record<
  ExpenseStatus,
  readonly ExpenseStatus[]
> = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['PAID'],
  REJECTED: [],
  PAID: [],
};

export function assertValidTransition(
  from: ExpenseStatus,
  to: ExpenseStatus,
): void {
  if (VALID_TRANSITIONS[from].includes(to)) {
    return;
  }

  throw new AppError(
    `Transição de status inválida: ${from} -> ${to}`,
    HttpStatus.CONFLICT,
    'INVALID_STATUS_TRANSITION',
  );
}
