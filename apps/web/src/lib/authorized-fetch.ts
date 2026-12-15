import 'server-only';

import type { ZodType } from 'zod';
import { apiFetch } from '@/lib/api-server';
import { readSessionCookie } from '@/lib/auth-cookie';

export type AuthorizedLoad<T> =
  { ok: true; data: T } | { ok: false; reason: 'unauthorized' | 'unavailable' };

export async function loadAuthorized<T>(
  path: string,
  schema: ZodType<T>,
): Promise<AuthorizedLoad<T>> {
  const token = await readSessionCookie();
  if (!token) {
    return { ok: false, reason: 'unauthorized' };
  }

  let response: Response;
  try {
    response = await apiFetch(path, { token });
  } catch {
    console.error(`[web] GET ${path} indisponível`);
    return { ok: false, reason: 'unavailable' };
  }

  if (response.status === 401 || response.status === 403) {
    return { ok: false, reason: 'unauthorized' };
  }

  if (!response.ok) {
    console.error(`[web] GET ${path} status=${response.status}`);
    return { ok: false, reason: 'unavailable' };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    console.error(`[web] GET ${path} JSON inválido`);
    return { ok: false, reason: 'unavailable' };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    console.error(`[web] GET ${path} resposta inválida`);
    return { ok: false, reason: 'unavailable' };
  }

  return { ok: true, data: parsed.data };
}
