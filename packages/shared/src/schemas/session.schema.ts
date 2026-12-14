import { z } from 'zod';
import { authUserSchema } from './auth-user.schema.js';
import type { AuthUser } from './auth-user.schema.js';

export const sessionResponseSchema = z.object({
  user: authUserSchema,
  expiresAt: z.number().int(),
  expiresIn: z.number().int().nonnegative(),
});

export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type SessionUser = AuthUser;
