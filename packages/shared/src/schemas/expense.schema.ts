import { z } from 'zod';
import {
  auditActionSchema,
  expenseCategorySchema,
  expenseStatusSchema,
  userRoleSchema,
} from '../constants/enums.js';
import { costCenterSchema } from './cost-center.schema.js';

export const EXPENSE_SEARCH_MAX_LENGTH = 160;

export const createExpenseSchema = z.object({
  costCenterId: z.string().uuid('Centro de custo inválido'),
  title: z
    .string()
    .trim()
    .min(3, 'Título deve ter no mínimo 3 caracteres')
    .max(160, 'Título deve ter no máximo 160 caracteres'),
  description: z
    .string()
    .trim()
    .max(1000, 'Descrição deve ter no máximo 1000 caracteres')
    .nullable()
    .optional(),
  amountCents: z
    .number()
    .int('Valor deve ser informado em centavos inteiros')
    .positive('Valor deve ser maior que zero'),
  category: expenseCategorySchema,
  expenseDate: z.coerce.date({
    error: 'Data da despesa inválida',
  }),
  receiptUrl: z.string().trim().min(1, 'Comprovante é obrigatório'),
});

export const listExpensesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: expenseStatusSchema.optional(),
  costCenterId: z.string().uuid().optional(),
  search: z
    .string()
    .trim()
    .min(1)
    .max(
      EXPENSE_SEARCH_MAX_LENGTH,
      `Busca deve ter no máximo ${EXPENSE_SEARCH_MAX_LENGTH} caracteres`,
    )
    .optional(),
});

export const exportExpensesQuerySchema = listExpensesQuerySchema.omit({
  page: true,
  limit: true,
});

export const rejectExpenseSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'O motivo da rejeição deve ter no mínimo 5 caracteres')
    .max(500, 'O motivo da rejeição deve ter no máximo 500 caracteres'),
});

export const paginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});

export const auditLogSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  expenseId: z.string().uuid(),
  actorId: z.string().uuid(),
  action: auditActionSchema,
  fromStatus: expenseStatusSchema.nullable(),
  toStatus: expenseStatusSchema,
  note: z.string().nullable(),
  createdAt: z.string().datetime(),
  actor: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
      email: z.string().email(),
      role: userRoleSchema,
    })
    .optional(),
});

export const expenseSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  userId: z.string().uuid(),
  costCenterId: z.string().uuid(),
  title: z.string(),
  description: z.string().nullable(),
  amountCents: z.number().int(),
  category: expenseCategorySchema,
  status: expenseStatusSchema,
  expenseDate: z.string().datetime(),
  receiptUrl: z.string(),
  rejectionReason: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const expenseUserSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().email(),
  role: userRoleSchema,
});

export const expenseDetailSchema = expenseSchema.extend({
  costCenter: costCenterSchema,
  user: expenseUserSummarySchema,
  auditLogs: z.array(auditLogSchema),
});

export const expenseCostCenterSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  code: z.string(),
  active: z.boolean(),
});

export const expenseListItemSchema = expenseSchema.extend({
  user: expenseUserSummarySchema,
  costCenter: expenseCostCenterSummarySchema,
});

export const paginatedExpensesSchema = z.object({
  data: z.array(expenseListItemSchema),
  meta: paginationMetaSchema,
});

export const dashboardSummarySchema = z.object({
  pendingCents: z.number().int().nonnegative(),
  approvedCents: z.number().int().nonnegative(),
  paidCents: z.number().int().nonnegative(),
  pendingCount: z.number().int().nonnegative(),
  byCostCenter: z.array(
    z.object({
      costCenterId: z.string().uuid(),
      name: z.string(),
      code: z.string(),
      monthlyBudgetCents: z.number().int().nullable(),
      spentCents: z.number().int().nonnegative(),
    }),
  ),
});

export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().nullable().optional(),
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type ListExpensesQuery = z.infer<typeof listExpensesQuerySchema>;
export type ExportExpensesQuery = z.infer<typeof exportExpensesQuerySchema>;
export type RejectExpenseInput = z.infer<typeof rejectExpenseSchema>;
export type PaginationMeta = z.infer<typeof paginationMetaSchema>;
export type AuditLogDTO = z.infer<typeof auditLogSchema>;
export type ExpenseDTO = z.infer<typeof expenseSchema>;
export type ExpenseUserSummary = z.infer<typeof expenseUserSummarySchema>;
export type ExpenseCostCenterSummary = z.infer<
  typeof expenseCostCenterSummarySchema
>;
export type ExpenseDetailDTO = z.infer<typeof expenseDetailSchema>;
export type ExpenseListItemDTO = z.infer<typeof expenseListItemSchema>;
export type PaginatedExpensesDTO = z.infer<typeof paginatedExpensesSchema>;
export type DashboardSummaryDTO = z.infer<typeof dashboardSummarySchema>;
export type ApiErrorDTO = z.infer<typeof apiErrorSchema>;
