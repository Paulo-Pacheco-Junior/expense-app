import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/common/errors/app.error.js';
import type { Env } from '../../src/config/env.js';
import type { AuthenticatedUser } from '../../src/modules/auth/authenticated-user.interface.js';
import { CSV_EXPORT_MAX_ROWS } from '../../src/modules/expenses/csv.js';
import { ExpensesService } from '../../src/modules/expenses/expenses.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import type { PushNotificationService } from '../../src/services/push-notification.service.js';

const manager: AuthenticatedUser = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Gestor',
  email: 'gestor@example.com',
  role: 'MANAGER',
  organizationId: '22222222-2222-4222-8222-222222222222',
  organization: {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Empresa',
    slug: 'empresa',
  },
};

describe('ExpensesService.exportCsv', () => {
  it('recusa 10001 linhas com EXPORT_LIMIT_EXCEEDED', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValue(
        Array.from({ length: CSV_EXPORT_MAX_ROWS + 1 }, () => ({})),
      );
    const prisma = { expense: { findMany } } as unknown as PrismaService;
    const service = new ExpensesService(
      prisma,
      {} as PushNotificationService,
      { get: vi.fn() } as unknown as ConfigService<Env, true>,
    );

    await expect(service.exportCsv(manager, {})).rejects.toSatisfy(
      (error: unknown) => {
        expect(error).toBeInstanceOf(AppError);
        const appError = error as AppError;
        expect(appError.getStatus()).toBe(HttpStatus.BAD_REQUEST);
        expect(appError.code).toBe('EXPORT_LIMIT_EXCEEDED');
        return true;
      },
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: CSV_EXPORT_MAX_ROWS + 1 }),
    );
  });
});
