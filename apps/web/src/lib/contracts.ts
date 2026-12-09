import { authUserSchema } from '@expenseapp/shared/auth-user';
import type { AuthUser } from '@expenseapp/shared/auth-user';
import { z } from 'zod';

export const sessionResponseSchema = z.object({
  user: authUserSchema,
  expiresAt: z.number().int(),
  expiresIn: z.number().int().nonnegative(),
});

export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type SessionUser = AuthUser;
