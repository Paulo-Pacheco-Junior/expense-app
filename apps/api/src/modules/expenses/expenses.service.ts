import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  AuditLogDTO,
  CreateExpenseInput,
  ExpenseDetailDTO,
  ExpenseDTO,
  ListExpensesQuery,
  PaginatedExpensesDTO,
  RejectExpenseInput,
} from '@expenseapp/shared';
import type { ExpenseStatus } from '@expenseapp/shared';
import { AppError } from '../../common/errors/app.error.js';
import {
  idempotencyCutoff,
  isIdempotencyKeyExpired,
} from '../../common/interceptors/idempotency.js';
import {
  AuditAction,
  CostCenter,
  Expense,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PushNotificationService } from '../../services/push-notification.service.js';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { csvCell } from './csv.js';
import { assertValidTransition } from './state-machine.js';

const expenseUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
} as const;

const expenseDetailInclude = {
  costCenter: true,
  user: { select: expenseUserSelect },
  auditLogs: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      actor: { select: expenseUserSelect },
    },
  },
} satisfies Prisma.ExpenseInclude;

type ExpenseDetailRecord = Prisma.ExpenseGetPayload<{
  include: typeof expenseDetailInclude;
}>;

function notFound(): never {
  throw new AppError(
    'Recurso não encontrado',
    HttpStatus.NOT_FOUND,
    'NOT_FOUND',
  );
}

function toExpenseDTO(expense: Expense): ExpenseDTO {
  return {
    id: expense.id,
    organizationId: expense.organizationId,
    userId: expense.userId,
    costCenterId: expense.costCenterId,
    title: expense.title,
    description: expense.description,
    amountCents: expense.amountCents,
    category: expense.category,
    status: expense.status,
    expenseDate: expense.expenseDate.toISOString(),
    receiptUrl: expense.receiptUrl,
    rejectionReason: expense.rejectionReason,
    createdAt: expense.createdAt.toISOString(),
    updatedAt: expense.updatedAt.toISOString(),
  };
}

function toCostCenterDTO(costCenter: CostCenter) {
  return {
    id: costCenter.id,
    organizationId: costCenter.organizationId,
    name: costCenter.name,
    code: costCenter.code,
    monthlyBudgetCents: costCenter.monthlyBudgetCents,
    active: costCenter.active,
    createdAt: costCenter.createdAt.toISOString(),
  };
}

function toAuditLogDTO(
  log: ExpenseDetailRecord['auditLogs'][number],
): AuditLogDTO {
  return {
    id: log.id,
    organizationId: log.organizationId,
    expenseId: log.expenseId,
    actorId: log.actorId,
    action: log.action,
    fromStatus: log.fromStatus,
    toStatus: log.toStatus,
    note: log.note,
    createdAt: log.createdAt.toISOString(),
    actor: log.actor,
  };
}

function toExpenseDetailDTO(expense: ExpenseDetailRecord): ExpenseDetailDTO {
  return {
    ...toExpenseDTO(expense),
    costCenter: toCostCenterDTO(expense.costCenter),
    user: expense.user,
    auditLogs: expense.auditLogs.map(toAuditLogDTO),
  };
}

type IdempotentReplay =
  | { kind: 'hit'; body: ExpenseDTO }
  | { kind: 'expired' }
  | { kind: 'missing' };

function isIdempotencyConflict(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pushNotificationService: PushNotificationService,
  ) {}

  async create(
    user: AuthenticatedUser,
    input: CreateExpenseInput,
    idempotencyKey?: string,
  ): Promise<ExpenseDTO> {
    const costCenter = await this.prisma.costCenter.findFirst({
      where: {
        id: input.costCenterId,
        organizationId: user.organizationId,
        active: true,
      },
    });

    if (!costCenter) {
      notFound();
    }

    try {
      const expense = await this.persistNewExpense(user, input, idempotencyKey);
      return toExpenseDTO(expense);
    } catch (error) {
      if (!idempotencyKey || !isIdempotencyConflict(error)) {
        throw error;
      }

      const replay = await this.readIdempotentReplay(
        user.organizationId,
        idempotencyKey,
      );
      if (replay.kind === 'hit') {
        return replay.body;
      }
      if (replay.kind === 'missing') {
        throw error;
      }

      try {
        const expense = await this.persistNewExpense(
          user,
          input,
          idempotencyKey,
        );
        return toExpenseDTO(expense);
      } catch (retryError) {
        if (!isIdempotencyConflict(retryError)) {
          throw retryError;
        }

        const winner = await this.readIdempotentReplay(
          user.organizationId,
          idempotencyKey,
        );
        if (winner.kind === 'hit') {
          return winner.body;
        }

        throw retryError;
      }
    }
  }

  private async persistNewExpense(
    user: AuthenticatedUser,
    input: CreateExpenseInput,
    idempotencyKey?: string,
  ): Promise<Expense> {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.expense.create({
        data: {
          organizationId: user.organizationId,
          userId: user.id,
          costCenterId: input.costCenterId,
          title: input.title,
          description: input.description ?? null,
          amountCents: input.amountCents,
          category: input.category,
          expenseDate: input.expenseDate,
          receiptUrl: input.receiptUrl,
          status: 'PENDING',
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId: user.organizationId,
          expenseId: created.id,
          actorId: user.id,
          action: AuditAction.CREATED,
          fromStatus: null,
          toStatus: 'PENDING',
          note: null,
        },
      });

      if (idempotencyKey) {
        await tx.idempotencyKey.create({
          data: {
            organizationId: user.organizationId,
            key: idempotencyKey,
            statusCode: HttpStatus.CREATED,
            responseBody: toExpenseDTO(
              created,
            ) as unknown as Prisma.InputJsonValue,
          },
        });
      }

      return created;
    });
  }

  private async readIdempotentReplay(
    organizationId: string,
    key: string,
  ): Promise<IdempotentReplay> {
    const existing = await this.prisma.idempotencyKey.findUnique({
      where: {
        organizationId_key: {
          organizationId,
          key,
        },
      },
    });

    if (!existing) {
      return { kind: 'missing' };
    }

    if (!isIdempotencyKeyExpired(existing.createdAt)) {
      return { kind: 'hit', body: existing.responseBody as ExpenseDTO };
    }

    await this.prisma.idempotencyKey.deleteMany({
      where: {
        id: existing.id,
        createdAt: { lt: idempotencyCutoff() },
      },
    });

    return { kind: 'expired' };
  }

  async list(
    user: AuthenticatedUser,
    query: ListExpensesQuery,
  ): Promise<PaginatedExpensesDTO> {
    const where = this.buildListWhere(user, query);
    const skip = (query.page - 1) * query.limit;

    const [total, expenses] = await this.prisma.$transaction([
      this.prisma.expense.count({ where }),
      this.prisma.expense.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: expenses.map(toExpenseDTO),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async findById(
    user: AuthenticatedUser,
    id: string,
  ): Promise<ExpenseDetailDTO> {
    const expense = await this.prisma.expense.findFirst({
      where: this.buildAccessWhere(user, id),
      include: expenseDetailInclude,
    });

    if (!expense) {
      notFound();
    }

    return toExpenseDetailDTO(expense);
  }

  async approve(user: AuthenticatedUser, id: string): Promise<ExpenseDTO> {
    return this.transition(user, id, 'APPROVED', AuditAction.APPROVED);
  }

  async reject(
    user: AuthenticatedUser,
    id: string,
    input: RejectExpenseInput,
  ): Promise<ExpenseDTO> {
    return this.transition(
      user,
      id,
      'REJECTED',
      AuditAction.REJECTED,
      input.reason,
    );
  }

  async pay(user: AuthenticatedUser, id: string): Promise<ExpenseDTO> {
    return this.transition(user, id, 'PAID', AuditAction.PAID);
  }

  async exportCsv(
    user: AuthenticatedUser,
    query: ListExpensesQuery,
  ): Promise<string> {
    const where = this.buildListWhere(user, query);
    const expenses = await this.prisma.expense.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { name: true, email: true } },
        costCenter: { select: { code: true, name: true } },
      },
    });

    const header = [
      'id',
      'titulo',
      'descricao',
      'amountCents',
      'categoria',
      'status',
      'expenseDate',
      'createdAt',
      'colaborador',
      'email',
      'centroCodigo',
      'centroNome',
      'receiptUrl',
      'rejectionReason',
    ];

    const rows = expenses.map((expense) => [
      csvCell(expense.id),
      csvCell(expense.title),
      csvCell(expense.description),
      csvCell(expense.amountCents),
      csvCell(expense.category),
      csvCell(expense.status),
      csvCell(expense.expenseDate.toISOString()),
      csvCell(expense.createdAt.toISOString()),
      csvCell(expense.user.name),
      csvCell(expense.user.email),
      csvCell(expense.costCenter.code),
      csvCell(expense.costCenter.name),
      csvCell(expense.receiptUrl),
      csvCell(expense.rejectionReason),
    ]);

    const lines = [header.join(','), ...rows.map((row) => row.join(','))];
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  private async transition(
    actor: AuthenticatedUser,
    id: string,
    toStatus: ExpenseStatus,
    action: (typeof AuditAction)[keyof typeof AuditAction],
    note: string | null = null,
  ): Promise<ExpenseDTO> {
    const { updated, expoPushToken } = await this.prisma.$transaction(
      async (tx) => {
        const expense = await tx.expense.findFirst({
          where: { id, organizationId: actor.organizationId },
          include: {
            user: { select: { expoPushToken: true } },
          },
        });

        if (!expense) {
          notFound();
        }

        assertValidTransition(expense.status, toStatus);

        const updateResult = await tx.expense.updateMany({
          where: {
            id: expense.id,
            organizationId: expense.organizationId,
            status: expense.status,
          },
          data: {
            status: toStatus,
            rejectionReason:
              toStatus === 'REJECTED' ? note : expense.rejectionReason,
          },
        });

        if (updateResult.count !== 1) {
          throw new AppError(
            'A despesa foi alterada por outra operação. Atualize e tente novamente.',
            HttpStatus.CONFLICT,
            'INVALID_STATUS_TRANSITION',
          );
        }

        const next = await tx.expense.findUniqueOrThrow({
          where: { id: expense.id },
        });

        await tx.auditLog.create({
          data: {
            organizationId: actor.organizationId,
            expenseId: expense.id,
            actorId: actor.id,
            action,
            fromStatus: expense.status,
            toStatus,
            note,
          },
        });

        return {
          updated: next,
          expoPushToken: expense.user.expoPushToken,
        };
      },
    );

    await this.pushNotificationService.notifyExpenseStatusChange({
      expoPushToken,
      title: updated.title,
      status: toStatus,
      rejectionReason: updated.rejectionReason,
    });

    return toExpenseDTO(updated);
  }

  private buildAccessWhere(
    user: AuthenticatedUser,
    id: string,
  ): Prisma.ExpenseWhereInput {
    const where: Prisma.ExpenseWhereInput = {
      id,
      organizationId: user.organizationId,
    };

    if (user.role === 'EMPLOYEE') {
      where.userId = user.id;
    }

    return where;
  }

  private buildListWhere(
    user: AuthenticatedUser,
    query: ListExpensesQuery,
  ): Prisma.ExpenseWhereInput {
    const where: Prisma.ExpenseWhereInput = {
      organizationId: user.organizationId,
    };

    if (user.role === 'EMPLOYEE') {
      where.userId = user.id;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.costCenterId) {
      where.costCenterId = query.costCenterId;
    }

    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    return where;
  }
}
