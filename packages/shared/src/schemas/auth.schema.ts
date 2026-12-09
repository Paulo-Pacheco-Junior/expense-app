import { z } from 'zod';
import { authUserSchema } from './auth-user.schema.js';

export {
  authUserSchema,
  organizationSummarySchema,
} from './auth-user.schema.js';
export type { AuthUser, OrganizationSummary } from './auth-user.schema.js';
export { loginSchema } from './login.schema.js';
export type { LoginInput } from './login.schema.js';

export const pushTokenSchema = z.object({
  expoPushToken: z.string().trim().min(1, 'Push token é obrigatório'),
});

export const loginResponseSchema = z.object({
  accessToken: z.string(),
  user: authUserSchema,
});

export const updatePushTokenResponseSchema = z.object({
  success: z.boolean(),
});

export type PushTokenInput = z.infer<typeof pushTokenSchema>;
export type UpdatePushTokenResponse = z.infer<
  typeof updatePushTokenResponseSchema
>;
export type LoginResponse = z.infer<typeof loginResponseSchema>;
