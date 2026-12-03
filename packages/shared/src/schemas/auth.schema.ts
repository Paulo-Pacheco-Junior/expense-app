import { z } from 'zod';
import { userRoleSchema } from '../constants/enums.js';

export const loginSchema = z.object({
  email: z.string().trim().email('E-mail inválido'),
  password: z.string().min(6, 'A senha deve ter no mínimo 6 caracteres'),
});

export const pushTokenSchema = z.object({
  expoPushToken: z.string().trim().min(1, 'Push token é obrigatório'),
});

export const organizationSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
});

export const authUserSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().email(),
  role: userRoleSchema,
  organization: organizationSummarySchema,
});

export const loginResponseSchema = z.object({
  accessToken: z.string(),
  user: authUserSchema,
});

export const updatePushTokenResponseSchema = z.object({
  success: z.boolean(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type PushTokenInput = z.infer<typeof pushTokenSchema>;
export type UpdatePushTokenResponse = z.infer<
  typeof updatePushTokenResponseSchema
>;
export type OrganizationSummary = z.infer<typeof organizationSummarySchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type LoginResponse = z.infer<typeof loginResponseSchema>;
