import { HttpStatus } from '@nestjs/common';
import type { ExpenseStatus } from '@expenseapp/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/common/errors/app.error.js';
import { assertValidTransition } from '../../src/modules/expenses/state-machine.js';

const validTransitions: ReadonlyArray<readonly [ExpenseStatus, ExpenseStatus]> =
  [
    ['PENDING', 'APPROVED'],
    ['PENDING', 'REJECTED'],
    ['APPROVED', 'PAID'],
  ];

const invalidTransitions: ReadonlyArray<
  readonly [ExpenseStatus, ExpenseStatus]
> = [
  ['PENDING', 'PAID'],
  ['APPROVED', 'REJECTED'],
  ['APPROVED', 'PENDING'],
  ['REJECTED', 'PENDING'],
  ['REJECTED', 'APPROVED'],
  ['REJECTED', 'PAID'],
  ['PAID', 'PENDING'],
  ['PAID', 'APPROVED'],
  ['PAID', 'REJECTED'],
];

describe('assertValidTransition', () => {
  it.each(validTransitions)('aceita %s -> %s', (from, to) => {
    expect(() => assertValidTransition(from, to)).not.toThrow();
  });

  it.each(invalidTransitions)('rejeita %s -> %s com 409', (from, to) => {
    expect(() => assertValidTransition(from, to)).toThrow(AppError);

    try {
      assertValidTransition(from, to);
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(appError.code).toBe('INVALID_STATUS_TRANSITION');
    }
  });
});
