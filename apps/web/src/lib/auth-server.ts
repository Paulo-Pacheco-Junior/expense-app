import 'server-only';
import { cache } from 'react';
import { authUserSchema } from '@expenseapp/shared';
import type { AuthUser } from '@expenseapp/shared';
import { apiFetch } from '@/lib/api-server';
import { readSessionCookie } from '@/lib/auth-cookie';
import { readTokenExpiry } from '@/lib/jwt';

export type SessionResult =
  | {
      status: 'authenticated';
      user: AuthUser;
      expiresAt: number;
      expiresIn: number;
    }
  | { status: 'anonymous' }
  | { status: 'unavailable' };

export const getSession = cache(async (): Promise<SessionResult> => {
  const token = await readSessionCookie();
  if (!token) {
    return { status: 'anonymous' };
  }

  const expiresAt = readTokenExpiry(token);
  const now = Math.floor(Date.now() / 1000);
  if (expiresAt === null || expiresAt <= now) {
    return { status: 'anonymous' };
  }

  let response: Response;
  try {
    response = await apiFetch('/auth/me', { token });
  } catch {
    return { status: 'unavailable' };
  }

  if (response.status === 401 || response.status === 403) {
    return { status: 'anonymous' };
  }
  if (!response.ok) {
    return { status: 'unavailable' };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { status: 'unavailable' };
  }

  const parsed = authUserSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 'unavailable' };
  }
  if (parsed.data.role !== 'MANAGER') {
    return { status: 'anonymous' };
  }

  return {
    status: 'authenticated',
    user: parsed.data,
    expiresAt,
    expiresIn: expiresAt - now,
  };
});
