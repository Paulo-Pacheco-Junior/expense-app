import { z } from 'zod';

export const createCostCenterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Nome do centro de custo deve ter no mínimo 2 caracteres')
    .max(120, 'Nome do centro de custo deve ter no máximo 120 caracteres'),
  code: z
    .string()
    .trim()
    .min(2, 'Código deve ter no mínimo 2 caracteres')
    .max(32, 'Código deve ter no máximo 32 caracteres')
    .transform((value) => value.toUpperCase()),
  monthlyBudgetCents: z
    .number()
    .int('Orçamento mensal deve ser um número inteiro em centavos')
    .positive('Orçamento mensal deve ser maior que zero')
    .nullable()
    .optional(),
});

export const costCenterSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  name: z.string(),
  code: z.string(),
  monthlyBudgetCents: z.number().int().nullable(),
  active: z.boolean(),
  createdAt: z.string().datetime(),
});

export type CreateCostCenterInput = z.infer<typeof createCostCenterSchema>;
export type CostCenterDTO = z.infer<typeof costCenterSchema>;
