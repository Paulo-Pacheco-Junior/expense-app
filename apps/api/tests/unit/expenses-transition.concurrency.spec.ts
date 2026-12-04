import { HttpStatus } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/common/errors/app.error.js';
import type { AuthenticatedUser } from '../../src/modules/auth/authenticated-user.interface.js';
import { ExpensesService } from '../../src/modules/expenses/expenses.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { PushNotificationService } from '../../src/services/push-notification.service.js';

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
    user: { expoPushToken: 'ExponentPushToken[test]' },
  };
}

function buildService(overrides: {
  updateCount: number;
}) {
  const expense = buildPendingExpense();
  const approved = { ...expense, status: 'APPROVED' as const };

  const auditLogCreate = vi.fn();
  const updateMany = vi
    .fn()
    .mockResolvedValue({ count: overrides.updateCount });
  const findFirst = vi.fn().mockResolvedValue(expense);
  const findUniqueOrThrow = vi.fn().mockResolvedValue(approved);

  const prisma = {
    $transaction: vi.fn(
      async (fn: (tx: {
        expense: {
          findFirst: typeof findFirst;
          updateMany: typeof updateMany;
          findUniqueOrThrow: typeof findUniqueOrThrow;
        };
        auditLog: { create: typeof auditLogCreate };
      }) => Promise<unknown>) => {
        const tx = {
          expense: { findFirst, updateMany, findUniqueOrThrow },
          auditLog: { create: auditLogCreate },
        };
        return fn(tx);
      },
    ),
  } as unknown as PrismaService;

  const pushNotificationService = {
    notifyExpenseStatusChange: vi.fn().mockResolvedValue(undefined),
  } as unknown as PushNotificationService;

  const service = new ExpensesService(prisma, pushNotificationService);

  return {
    service,
    expense,
    approved,
    auditLogCreate,
    updateMany,
    pushNotificationService,
  };
}

describe('ExpensesService.transition — concorrência', () => {
  it('retorna 409, não grava AuditLog nem envia push se o update condicional não afetar linhas', async () => {
    const { service, auditLogCreate, updateMany, pushNotificationService } =
      buildService({ updateCount: 0 });

    await expect(
      service.approve(manager, buildPendingExpense().id),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(appError.code).toBe('INVALID_STATUS_TRANSITION');
      return true;
    });

    expect(updateMany).toHaveBeenCalledOnce();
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

  it('grava AuditLog na mesma transação e envia push apenas após commit bem-sucedido', async () => {
    const {
      service,
      expense,
      approved,
      auditLogCreate,
      pushNotificationService,
    } = buildService({ updateCount: 1 });

    const result = await service.approve(manager, expense.id);

    expect(auditLogCreate).toHaveBeenCalledOnce();
    expect(auditLogCreate).toHaveBeenCalledWith({
      data: {
        organizationId: manager.organizationId,
        expenseId: expense.id,
        actorId: manager.id,
        action: 'APPROVED',
        fromStatus: 'PENDING',
        toStatus: 'APPROVED',
        note: null,
      },
    });
    expect(
      pushNotificationService.notifyExpenseStatusChange,
    ).toHaveBeenCalledOnce();
    expect(result.status).toBe('APPROVED');
    expect(result.id).toBe(approved.id);
  });
});