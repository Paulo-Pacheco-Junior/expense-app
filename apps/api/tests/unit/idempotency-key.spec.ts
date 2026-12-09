import { HttpStatus } from '@nestjs/common';
import { Prisma } from '../../src/generated/prisma/client.js';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/common/errors/app.error.js';
import { isIdempotencyConflict } from '../../src/common/idempotency/conflict.js';
import { hashExpenseInput } from '../../src/common/idempotency/hash.js';
import {
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_TTL_MS,
  isIdempotencyKeyExpired,
  readIdempotencyKey,
} from '../../src/common/interceptors/idempotency.js';
import type { CreateExpenseInput } from '@expenseapp/shared';

const organizationId = '22222222-2222-4222-8222-222222222222';

function p2002(target: unknown): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { target },
  });
}

describe('readIdempotencyKey', () => {
  it('aceita chave no limite e ignora espaços', () => {
    const key = 'a'.repeat(IDEMPOTENCY_KEY_MAX_LENGTH);
    expect(readIdempotencyKey(`  ${key}  `)).toBe(key);
  });

  it('retorna undefined para header ausente ou vazio', () => {
    expect(readIdempotencyKey(undefined)).toBeUndefined();
    expect(readIdempotencyKey('   ')).toBeUndefined();
    expect(readIdempotencyKey([''])).toBeUndefined();
  });

  it('rejeita chave acima de 255 caracteres com 400', () => {
    expect(() => readIdempotencyKey('k'.repeat(256))).toThrowError(AppError);

    try {
      readIdempotencyKey('k'.repeat(256));
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(appError.code).toBe('IDEMPOTENCY_KEY_TOO_LONG');
    }
  });
});

describe('isIdempotencyKeyExpired', () => {
  const now = new Date('2026-03-31T12:00:00.000Z');

  it('considera expirada a chave mais velha que a janela de 30 dias', () => {
    const createdAt = new Date(now.getTime() - IDEMPOTENCY_TTL_MS - 1);
    expect(isIdempotencyKeyExpired(createdAt, now)).toBe(true);
  });

  it('mantém a chave dentro da janela', () => {
    const createdAt = new Date(now.getTime() - IDEMPOTENCY_TTL_MS);
    expect(isIdempotencyKeyExpired(createdAt, now)).toBe(false);
  });
});

describe('isIdempotencyConflict', () => {
  it('aceita P2002 da unique organizationId+key', () => {
    expect(isIdempotencyConflict(p2002(['organizationId', 'key']))).toBe(true);
  });

  it('aceita P2002 sem target para não perder replay', () => {
    expect(isIdempotencyConflict(p2002(undefined))).toBe(true);
  });

  it('ignora unique de outra entidade', () => {
    expect(isIdempotencyConflict(p2002(['organizationId', 'code']))).toBe(
      false,
    );
  });
});

describe('hashExpenseInput', () => {
  const base: CreateExpenseInput = {
    costCenterId: organizationId,
    title: 'Almoço',
    description: null,
    amountCents: 8550,
    category: 'FOOD',
    expenseDate: new Date('2026-12-01T00:00:00.000Z'),
    receiptUrl: 'http://localhost:3333/uploads/receipts/a.png',
  };

  it('é estável para o mesmo DTO normalizado', () => {
    expect(hashExpenseInput(base)).toBe(
      hashExpenseInput({
        ...base,
        expenseDate: new Date('2026-12-01T15:00:00.000Z'),
      }),
    );
  });

  it('muda quando o título muda', () => {
    expect(hashExpenseInput(base)).not.toBe(
      hashExpenseInput({ ...base, title: 'Jantar' }),
    );
  });
});
