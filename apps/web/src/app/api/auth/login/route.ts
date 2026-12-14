import { loginResponseSchema, loginSchema } from '@expenseapp/shared';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ApiUrlMissingError, apiFetch } from '@/lib/api-server';
import { setSessionCookie } from '@/lib/auth-cookie';
import { sessionResponseSchema } from '@expenseapp/shared/session';
import { isTrustedPostOrigin } from '@/lib/csrf';
import { readTokenExpiry } from '@/lib/jwt';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});

function errorResponse(
  status: number,
  code: string,
  message: string,
  details: unknown = null,
) {
  console.error(`[auth] login status=${status} code=${code}`);
  return NextResponse.json(
    { code, message, details },
    { status, headers: NO_STORE },
  );
}

export async function POST(request: Request) {
  if (!isTrustedPostOrigin(request)) {
    return errorResponse(
      403,
      'CSRF_REJECTED',
      'Origem da requisição não permitida.',
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return errorResponse(400, 'VALIDATION_ERROR', 'Dados inválidos', {
      formErrors: ['JSON inválido'],
      fieldErrors: {},
    });
  }

  const input = loginSchema.safeParse(payload);
  if (!input.success) {
    return errorResponse(
      400,
      'VALIDATION_ERROR',
      'Dados inválidos',
      z.flattenError(input.error),
    );
  }

  let response: Response;
  try {
    response = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input.data),
    });
  } catch (error) {
    if (error instanceof ApiUrlMissingError) {
      return errorResponse(503, 'API_UNAVAILABLE', 'API indisponível.');
    }
    return errorResponse(503, 'API_UNAVAILABLE', 'API indisponível.');
  }

  if (response.status === 401) {
    return errorResponse(401, 'INVALID_CREDENTIALS', 'Credenciais inválidas');
  }

  if (response.status >= 400 && response.status < 500) {
    const body: unknown = await response.json().catch(() => null);
    const parsed = apiErrorSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(
        response.status,
        'BAD_REQUEST',
        'Não foi possível entrar.',
      );
    }
    return errorResponse(
      response.status,
      parsed.data.code,
      parsed.data.message,
      parsed.data.details ?? null,
    );
  }

  if (!response.ok) {
    return errorResponse(503, 'API_UNAVAILABLE', 'API indisponível.');
  }

  const body: unknown = await response.json().catch(() => null);
  const parsed = loginResponseSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      502,
      'INVALID_API_RESPONSE',
      'A API retornou uma resposta inválida.',
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const expiresAt = readTokenExpiry(parsed.data.accessToken);
  if (expiresAt === null || expiresAt <= now) {
    return errorResponse(
      502,
      'INVALID_API_RESPONSE',
      'A API retornou uma resposta inválida.',
    );
  }

  if (parsed.data.user.role !== 'MANAGER') {
    return errorResponse(
      403,
      'MANAGER_ONLY',
      'O painel web é exclusivo para gestores. O app mobile é o canal do colaborador.',
    );
  }

  const session = {
    user: parsed.data.user,
    expiresAt,
    expiresIn: expiresAt - now,
  };
  const sessionParsed = sessionResponseSchema.safeParse(session);
  if (!sessionParsed.success) {
    return errorResponse(
      502,
      'INVALID_API_RESPONSE',
      'A API retornou uma resposta inválida.',
    );
  }

  await setSessionCookie(parsed.data.accessToken, sessionParsed.data.expiresIn);
  return NextResponse.json(sessionParsed.data, { headers: NO_STORE });
}
