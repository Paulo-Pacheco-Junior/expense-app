import { HttpStatus } from '@nestjs/common';
import { AppError } from '../errors/app.error.js';

export const IDEMPOTENCY_HEADER = 'idempotency-key';
export const IDEMPOTENCY_KEY_MAX_LENGTH = 255;

/** Janela em que o replay é garantido. Depois disso a chave é apagada. */
export const IDEMPOTENCY_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const IDEMPOTENCY_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

export function readIdempotencyKey(
  value: string | string[] | undefined,
): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') {
    return undefined;
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }

  if (trimmed.length > IDEMPOTENCY_KEY_MAX_LENGTH) {
    throw new AppError(
      'O header Idempotency-Key deve ter no máximo 255 caracteres',
      HttpStatus.BAD_REQUEST,
      'IDEMPOTENCY_KEY_TOO_LONG',
    );
  }

  return trimmed;
}

export function idempotencyCutoff(now = new Date()): Date {
  return new Date(now.getTime() - IDEMPOTENCY_TTL_MS);
}

export function isIdempotencyKeyExpired(
  createdAt: Date,
  now = new Date(),
): boolean {
  return createdAt.getTime() < idempotencyCutoff(now).getTime();
}
