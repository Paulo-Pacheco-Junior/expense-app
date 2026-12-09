import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/common/errors/app.error.js';
import type { Env } from '../../src/config/env.js';
import type { AuthenticatedUser } from '../../src/modules/auth/authenticated-user.interface.js';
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

function buildPendingExpense() {
  const now = new Date('2026-03-01T12:00:00.000Z');
  return {
    id: '33333333-3333-4333-8333-333333333333',
    organizationId: manager.organizationId,
    userId: '44444444-4444-4444-8444-444444444444',
    costCenterId: '55555555-5555-4555-8555-555555555555',
    title: 'Almoço',
    description: null,
    amountCents: 4550,
    category: 'FOOD' as const,
    status: 'PENDING' as const,
    expenseDate: now,
    receiptUrl: 'http://localhost/uploads/sample-receipt.jpg',
    rejectionReason: null,
    createdAt: now,
    updatedAt: now,
    user: {
      id: '44444444-4444-4444-8444-444444444444',
      expoPushToken: 'ExponentPushToken[test]',
    },
  };
}

function buildService(overrides: {
  updateCount: number;
  conflictStatus?: 'APPROVED' | 'REJECTED' | 'PAID';
  notifyImpl?: () => Promise<void>;
  pauseBeforeCommit?: () => Promise<void>;
}) {
  const expense = buildPendingExpense();
  const approved = { ...expense, status: 'APPROVED' as const };
  const conflict = {
    ...expense,
    status: overrides.conflictStatus ?? 'REJECTED',
  };

  const auditLogCreate = vi.fn();
  const updateMany = vi
    .fn()
    .mockResolvedValue({ count: overrides.updateCount });
  const findFirst = vi
    .fn()
    .mockResolvedValueOnce(expense)
    .mockResolvedValueOnce(conflict);
  const findUniqueOrThrow = vi.fn().mockResolvedValue(approved);

  const notifyExpenseStatusChange = vi
    .fn()
    .mockImplementation(overrides.notifyImpl ?? (async () => undefined));

  const transaction = vi.fn(
    async (
      fn: (tx: {
        expense: {
          findFirst: typeof findFirst;
          updateMany: typeof updateMany;
          findUniqueOrThrow: typeof findUniqueOrThrow;
        };
        auditLog: { create: typeof auditLogCreate };
      }) => Promise<unknown>,
    ) => {
      const tx = {
        expense: { findFirst, updateMany, findUniqueOrThrow },
        auditLog: { create: auditLogCreate },
      };
      const result = await fn(tx);
      await overrides.pauseBeforeCommit?.();
      return result;
    },
  );

  const prisma = {
    $transaction: transaction,
  } as unknown as PrismaService;

  const pushNotificationService = {
    notifyExpenseStatusChange,
  } as unknown as PushNotificationService;

  const config = {
    get: vi.fn().mockReturnValue('http://localhost:3333'),
  } as unknown as ConfigService<Env, true>;

  const service = new ExpensesService(prisma, pushNotificationService, config);

  return {
    service,
    expense,
    approved,
    auditLogCreate,
    updateMany,
    pushNotificationService,
    transaction,
    notifyExpenseStatusChange,
  };
}

describe('ExpensesService.transition — concorrência', () => {
  it('classifica corrida com status diferente como CONCURRENT_MODIFICATION', async () => {
    const { service, auditLogCreate, updateMany, pushNotificationService } =
      buildService({ updateCount: 0, conflictStatus: 'REJECTED' });

    await expect(
      service.approve(manager, buildPendingExpense().id),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(appError.code).toBe('CONCURRENT_MODIFICATION');
      expect(appError.details).toEqual({ currentStatus: 'REJECTED' });
      return true;
    });

    expect(updateMany).toHaveBeenCalledOnce();
    expect(auditLogCreate).not.toHaveBeenCalled();
    expect(
      pushNotificationService.notifyExpenseStatusChange,
    ).not.toHaveBeenCalled();
  });

  it('classifica corrida que já chegou no destino como ALREADY_IN_STATE', async () => {
    const { service, auditLogCreate, pushNotificationService } = buildService({
      updateCount: 0,
      conflictStatus: 'APPROVED',
    });

    await expect(
      service.approve(manager, buildPendingExpense().id),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.code).toBe('ALREADY_IN_STATE');
      return true;
    });

    expect(auditLogCreate).not.toHaveBeenCalled();
    expect(
      pushNotificationService.notifyExpenseStatusChange,
    ).not.toHaveBeenCalled();
  });

  it('condiciona update ao id, organizationId e status observados na leitura', async () => {
    const { service, expense, updateMany } = buildService({ updateCount: 1 });

    await service.approve(manager, expense.id);

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: expense.id,
        organizationId: expense.organizationId,
        status: expense.status,
      },
      data: {
        status: 'APPROVED',
        rejectionReason: expense.rejectionReason,
      },
    });
  });

  it('grava AuditLog na transação e só dispara o push depois que ela resolve', async () => {
    let releaseCommit: () => void = () => undefined;
    const commitGate = new Promise<void>((resolve) => {
      releaseCommit = resolve;
    });
    let commitPaused = false;

    const {
      service,
      expense,
      approved,
      auditLogCreate,
      notifyExpenseStatusChange,
    } = buildService({
      updateCount: 1,
      pauseBeforeCommit: async () => {
        commitPaused = true;
        await commitGate;
      },
    });

    const pending = service.approve(manager, expense.id);
    await vi.waitFor(() => expect(commitPaused).toBe(true));

    expect(auditLogCreate).toHaveBeenCalledOnce();
    expect(notifyExpenseStatusChange).not.toHaveBeenCalled();

    releaseCommit();

    await expect(pending).resolves.toMatchObject({
      status: 'APPROVED',
      id: approved.id,
    });
    expect(notifyExpenseStatusChange).toHaveBeenCalledOnce();
  });

  it('não derruba a resposta se o push falhar', async () => {
    const { service, expense } = buildService({
      updateCount: 1,
      notifyImpl: async () => {
        throw new Error('expo down');
      },
    });

    await expect(service.approve(manager, expense.id)).resolves.toMatchObject({
      status: 'APPROVED',
    });
  });
});
