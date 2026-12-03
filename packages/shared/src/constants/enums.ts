import { z } from 'zod';

export const USER_ROLES = ['EMPLOYEE', 'MANAGER'] as const;
export const userRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof userRoleSchema>;

export const EXPENSE_CATEGORIES = [
  'FOOD',
  'TRANSPORT',
  'LODGING',
  'SUPPLIES',
  'OTHER',
] as const;
export const expenseCategorySchema = z.enum(EXPENSE_CATEGORIES);
export type ExpenseCategory = z.infer<typeof expenseCategorySchema>;

export const EXPENSE_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'PAID',
] as const;
export const expenseStatusSchema = z.enum(EXPENSE_STATUSES);
export type ExpenseStatus = z.infer<typeof expenseStatusSchema>;

export const AUDIT_ACTIONS = [
  'CREATED',
  'APPROVED',
  'REJECTED',
  'PAID',
] as const;
export const auditActionSchema = z.enum(AUDIT_ACTIONS);
export type AuditAction = z.infer<typeof auditActionSchema>;
