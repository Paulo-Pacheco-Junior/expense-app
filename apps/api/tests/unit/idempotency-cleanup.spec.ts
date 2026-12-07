import { describe, expect, it, vi } from 'vitest';
import { IdempotencyCleanupService } from '../../src/common/interceptors/idempotency-cleanup.service.js';
import {
  IDEMPOTENCY_TTL_MS,
  idempotencyCutoff,
} from '../../src/common/interceptors/idempotency.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

describe('IdempotencyCleanupService.purgeExpired', () => {
  it('apaga somente chaves anteriores ao corte de 30 dias', async () => {
    const deleteMany = vi.fn().mockResolvedValue({ count: 4 });
    const prisma = {
      idempotencyKey: { deleteMany },
    } as unknown as PrismaService;
    const service = new IdempotencyCleanupService(prisma);
    const now = new Date('2026-03-31T12:00:00.000Z');

    const removed = await service.purgeExpired(now);

    expect(removed).toBe(4);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { createdAt: { lt: idempotencyCutoff(now) } },
    });
    expect(idempotencyCutoff(now).getTime()).toBe(
      now.getTime() - IDEMPOTENCY_TTL_MS,
    );
  });

  it('não propaga falha do banco', async () => {
    const deleteMany = vi.fn().mockRejectedValue(new Error('db down'));
    const prisma = {
      idempotencyKey: { deleteMany },
    } as unknown as PrismaService;
    const service = new IdempotencyCleanupService(prisma);

    await expect(service.purgeExpired()).resolves.toBe(0);
  });
});
