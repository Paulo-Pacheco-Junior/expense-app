import { HttpStatus } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/common/errors/app.error.js';
import { IdempotencyInterceptor } from '../../src/common/interceptors/idempotency.interceptor.js';
import {
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_TTL_MS,
  isIdempotencyKeyExpired,
  readIdempotencyKey,
} from '../../src/common/interceptors/idempotency.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

const organizationId = '22222222-2222-4222-8222-222222222222';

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

describe('IdempotencyInterceptor', () => {
  function setup(header: string | undefined, createdAt?: Date) {
    const response = { status: vi.fn() };
    const next = { handle: vi.fn().mockReturnValue(of({ ok: true })) };
    const findUnique = vi.fn().mockResolvedValue(
      createdAt
        ? {
            id: 'key-id',
            createdAt,
            statusCode: 201,
            responseBody: { id: 'expense-id' },
          }
        : null,
    );
    const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      idempotencyKey: { findUnique, deleteMany },
    } as unknown as PrismaService;

    const interceptor = new IdempotencyInterceptor(prisma);
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({
          headers: header ? { 'idempotency-key': header } : {},
          user: { organizationId },
        }),
        getResponse: () => response,
      }),
    };

    return { interceptor, context, next, response, deleteMany };
  }

  it('segue o fluxo quando não há chave', async () => {
    const { interceptor, context, next, response } = setup(undefined);

    await interceptor.intercept(context as never, next);

    expect(next.handle).toHaveBeenCalledOnce();
    expect(response.status).not.toHaveBeenCalled();
  });

  it('rejeita chave longa antes de consultar o banco', async () => {
    const { interceptor, context, next } = setup('x'.repeat(256));

    await expect(interceptor.intercept(context as never, next)).rejects.toBeInstanceOf(
      AppError,
    );
    expect(next.handle).not.toHaveBeenCalled();
  });

  it('replay de chave vigente devolve o status e o JSON salvos', async () => {
    const { interceptor, context, next, response } = setup(
      'chave-vigente',
      new Date(),
    );

    const result = await interceptor.intercept(context as never, next);

    expect(response.status).toHaveBeenCalledWith(201);
    expect(next.handle).not.toHaveBeenCalled();
    await expect(firstValueFrom(result)).resolves.toEqual({ id: 'expense-id' });
  });

  it('apaga chave expirada e deixa a requisição seguir', async () => {
    const createdAt = new Date(Date.now() - IDEMPOTENCY_TTL_MS - 1000);
    const { interceptor, context, next, response, deleteMany } = setup(
      'chave-expirada',
      createdAt,
    );

    await interceptor.intercept(context as never, next);

    expect(deleteMany).toHaveBeenCalledOnce();
    expect(next.handle).toHaveBeenCalledOnce();
    expect(response.status).not.toHaveBeenCalled();
  });
});
