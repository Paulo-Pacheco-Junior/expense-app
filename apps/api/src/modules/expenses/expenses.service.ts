import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  AuditLogDTO,
  CreateExpenseInput,
  ExpenseDetailDTO,
  ExpenseDTO,
  ExpenseListItemDTO,
  ExportExpensesQuery,
  ListExpensesQuery,
  PaginatedExpensesDTO,
  RejectExpenseInput,
} from '@expenseapp/shared';
import { expenseSchema } from '@expenseapp/shared';
import type { ExpenseStatus } from '@expenseapp/shared';
import { hashExpenseInput } from '../../common/idempotency/hash.js';
import { isIdempotencyConflict } from '../../common/idempotency/conflict.js';
import {
  idempotencyCutoff,
  isIdempotencyKeyExpired,
} from '../../common/interceptors/idempotency.js';
import { AppError } from '../../common/errors/app.error.js';
import {
  isAllowedReceiptUrl,
  resolveReceiptPath,
} from '../../common/receipts/receipt-url.js';
import { toCivilNoonUtc } from '../../common/time/civil-date.js';
import { Env } from '../../config/env.js';
import {
  AuditAction,
  CostCenter,
  Expense,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PushNotificationService } from '../../services/push-notification.service.js';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { csvCell, CSV_EXPORT_MAX_ROWS, CSV_SEPARATOR } from './csv.js';
import { assertValidTransition } from './state-machine.js';

const expenseUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
} as const;

/**
 * Resumo do centro na listagem. A despesa já está filtrada por organização,
 * então estes campos não atravessam o tenancy.
 */
const expenseCostCenterSelect = {
  id: true,
  name: true,
  code: true,
  active: true,
} as const;

const expenseListInclude = {
  user: { select: expenseUserSelect },
  costCenter: { select: expenseCostCenterSelect },
} satisfies Prisma.ExpenseInclude;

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

type ExpenseListRecord = Prisma.ExpenseGetPayload<{
  include: typeof expenseListInclude;
}>;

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

/** Bytes do comprovante de uma despesa autorizada, com o Content-Type real. */
export interface ExpenseReceipt {
  file: Buffer;
  contentType: string;
}

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');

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

function toExpenseListItemDTO(expense: ExpenseListRecord): ExpenseListItemDTO {
  return {
    ...toExpenseDTO(expense),
    user: expense.user,
    costCenter: expense.costCenter,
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
  | { kind: 'mismatch' }
  | { kind: 'expired' }
  | { kind: 'missing' };

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pushNotificationService: PushNotificationService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async create(
    user: AuthenticatedUser,
    input: CreateExpenseInput,
    idempotencyKey?: string,
  ): Promise<ExpenseDTO> {
    const normalized: CreateExpenseInput = {
      ...input,
      description: input.description ?? null,
      expenseDate: toCivilNoonUtc(input.expenseDate),
    };

    this.assertReceiptUrl(normalized.receiptUrl);

    const bodyHash = hashExpenseInput(normalized);

    if (idempotencyKey) {
      const replay = await this.readIdempotentReplay(
        user,
        idempotencyKey,
        bodyHash,
      );
      if (replay.kind === 'hit') {
        return replay.body;
      }
      if (replay.kind === 'mismatch') {
        this.throwPayloadMismatch();
      }
    }

    await this.assertActiveCostCenter(
      user.organizationId,
      normalized.costCenterId,
    );

    try {
      const expense = await this.persistNewExpense(
        user,
        normalized,
        idempotencyKey,
        bodyHash,
      );
      return toExpenseDTO(expense);
    } catch (error) {
      if (!idempotencyKey || !isIdempotencyConflict(error)) {
        throw error;
      }

      const replay = await this.readIdempotentReplay(
        user,
        idempotencyKey,
        bodyHash,
      );
      if (replay.kind === 'hit') {
        return replay.body;
      }
      if (replay.kind === 'mismatch') {
        this.throwPayloadMismatch();
      }

      throw new AppError(
        'Não foi possível concluir a criação idempotente. Tente novamente com uma nova chave.',
        HttpStatus.CONFLICT,
        'IDEMPOTENCY_KEY_REUSED',
      );
    }
  }

  private throwPayloadMismatch(): never {
    throw new AppError(
      'A Idempotency-Key já foi usada com outro payload ou usuário nesta organização',
      HttpStatus.CONFLICT,
      'IDEMPOTENCY_PAYLOAD_MISMATCH',
    );
  }

  private assertReceiptUrl(receiptUrl: string): void {
    const apiPublicUrl = this.config.get('API_PUBLIC_URL', { infer: true });
    if (!isAllowedReceiptUrl(receiptUrl, apiPublicUrl)) {
      throw new AppError(
        'URL do comprovante inválida. Envie o arquivo via upload e use a URL retornada.',
        HttpStatus.BAD_REQUEST,
        'INVALID_RECEIPT_URL',
      );
    }
  }

  private async assertActiveCostCenter(
    organizationId: string,
    costCenterId: string,
  ): Promise<void> {
    const costCenter = await this.prisma.costCenter.findFirst({
      where: {
        id: costCenterId,
        organizationId,
        active: true,
      },
    });

    if (!costCenter) {
      notFound();
    }
  }

  private async persistNewExpense(
    user: AuthenticatedUser,
    input: CreateExpenseInput,
    idempotencyKey: string | undefined,
    bodyHash: string,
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
            userId: user.id,
            key: idempotencyKey,
            bodyHash,
            statusCode: HttpStatus.CREATED,
            responseBody: toExpenseDTO(created),
          },
        });
      }

      return created;
    });
  }

  private async readIdempotentReplay(
    user: AuthenticatedUser,
    key: string,
    bodyHash: string,
  ): Promise<IdempotentReplay> {
    const existing = await this.prisma.idempotencyKey.findUnique({
      where: {
        organizationId_key: {
          organizationId: user.organizationId,
          key,
        },
      },
    });

    if (!existing) {
      return { kind: 'missing' };
    }

    if (isIdempotencyKeyExpired(existing.createdAt)) {
      await this.prisma.idempotencyKey.deleteMany({
        where: {
          id: existing.id,
          createdAt: { lt: idempotencyCutoff() },
        },
      });
      return { kind: 'expired' };
    }

    if (existing.userId !== user.id || existing.bodyHash !== bodyHash) {
      return { kind: 'mismatch' };
    }

    const parsed = expenseSchema.safeParse(existing.responseBody);
    if (!parsed.success) {
      throw new AppError(
        'A resposta salva desta Idempotency-Key é inválida. Use uma nova chave.',
        HttpStatus.CONFLICT,
        'IDEMPOTENCY_RESPONSE_INVALID',
      );
    }

    return { kind: 'hit', body: parsed.data };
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
        include: expenseListInclude,
      }),
    ]);

    return {
      data: expenses.map(toExpenseListItemDTO),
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

  /**
   * Devolve os bytes do comprovante da despesa autorizada. Aplica a mesma
   * regra de acesso de `findById`: organização do JWT e, para EMPLOYEE,
   * apenas a própria despesa. Fora disso, 404.
   */
  async readReceipt(
    user: AuthenticatedUser,
    id: string,
  ): Promise<ExpenseReceipt> {
    const expense = await this.prisma.expense.findFirst({
      where: this.buildAccessWhere(user, id),
      select: { receiptUrl: true },
    });

    if (!expense) {
      notFound();
    }

    const resolved = resolveReceiptPath(expense.receiptUrl);
    if (!resolved) {
      notFound();
    }

    const filePath = path.join(
      UPLOADS_ROOT,
      resolved.pathname.slice('/uploads'.length),
    );

    try {
      return {
        file: await readFile(filePath),
        contentType: resolved.contentType,
      };
    } catch {
      notFound();
    }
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
    query: ExportExpensesQuery,
  ): Promise<string> {
    const where = this.buildListWhere(user, query);
    const expenses = await this.prisma.expense.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: CSV_EXPORT_MAX_ROWS + 1,
      include: {
        user: { select: { name: true, email: true } },
        costCenter: { select: { code: true, name: true } },
      },
    });

    if (expenses.length > CSV_EXPORT_MAX_ROWS) {
      throw new AppError(
        `A exportação excede o limite de ${CSV_EXPORT_MAX_ROWS} linhas. Aplique filtros.`,
        HttpStatus.BAD_REQUEST,
        'EXPORT_LIMIT_EXCEEDED',
      );
    }

    // `receiptUrl` é o identificador/URL lógica do comprovante, não uma URL
    // pública de download: os bytes são servidos por
    // GET /api/v1/expenses/:id/receipt.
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

    const lines = [
      header.join(CSV_SEPARATOR),
      ...rows.map((row) => row.join(CSV_SEPARATOR)),
    ];
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  private async transition(
    actor: AuthenticatedUser,
    id: string,
    toStatus: ExpenseStatus,
    action: (typeof AuditAction)[keyof typeof AuditAction],
    note: string | null = null,
  ): Promise<ExpenseDTO> {
    const { updated, expoPushToken, userId } = await this.prisma.$transaction(
      async (tx) => {
        const expense = await tx.expense.findFirst({
          where: { id, organizationId: actor.organizationId },
          include: {
            user: { select: { id: true, expoPushToken: true } },
          },
        });

        if (!expense) {
          notFound();
        }

        if (expense.status === toStatus) {
          throw new AppError(
            `A despesa já está com o status ${toStatus}`,
            HttpStatus.CONFLICT,
            'ALREADY_IN_STATE',
            { currentStatus: expense.status },
          );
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
          const current = await tx.expense.findFirst({
            where: {
              id: expense.id,
              organizationId: expense.organizationId,
            },
          });

          if (!current) {
            notFound();
          }

          if (current.status === toStatus) {
            throw new AppError(
              `A despesa já está com o status ${toStatus}`,
              HttpStatus.CONFLICT,
              'ALREADY_IN_STATE',
              { currentStatus: current.status },
            );
          }

          throw new AppError(
            'A despesa foi alterada por outra operação. Atualize e tente novamente.',
            HttpStatus.CONFLICT,
            'CONCURRENT_MODIFICATION',
            { currentStatus: current.status },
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
          userId: expense.userId,
        };
      },
    );

    void this.pushNotificationService
      .notifyExpenseStatusChange({
        userId,
        organizationId: actor.organizationId,
        expoPushToken,
        expenseId: updated.id,
        title: updated.title,
        status: toStatus,
        rejectionReason: updated.rejectionReason,
      })
      .catch(() => undefined);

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
    query: ListExpensesQuery | ExportExpensesQuery,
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
