import {
  apiErrorSchema,
  costCenterSchema,
  createCostCenterSchema,
} from '@expenseapp/shared';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ApiUrlMissingError, apiFetch } from '@/lib/api-server';
import { readSessionCookie } from '@/lib/auth-cookie';
import { isTrustedPostOrigin } from '@/lib/csrf';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

function errorResponse(
  status: number,
  code: string,
  message: string,
  details: unknown = null,
) {
  console.error(`[cost-centers] create status=${status} code=${code}`);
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

  const token = await readSessionCookie();
  if (!token) {
    return errorResponse(401, 'UNAUTHORIZED', 'Sessão expirada.');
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

  const input = createCostCenterSchema.safeParse(payload);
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
    response = await apiFetch('/cost-centers', {
      method: 'POST',
      token,
      body: JSON.stringify(input.data),
    });
  } catch (error) {
    if (error instanceof ApiUrlMissingError) {
      return errorResponse(503, 'API_UNAVAILABLE', 'API indisponível.');
    }
    return errorResponse(503, 'API_UNAVAILABLE', 'API indisponível.');
  }

  if (!response.ok) {
    if (response.status >= 500) {
      return errorResponse(503, 'API_UNAVAILABLE', 'API indisponível.');
    }

    const body: unknown = await response.json().catch(() => null);
    const parsed = apiErrorSchema.safeParse(body);
    if (!parsed.success) {
      if (response.status === 401) {
        return errorResponse(401, 'UNAUTHORIZED', 'Sessão expirada.');
      }
      return errorResponse(
        response.status,
        'BAD_REQUEST',
        'Não foi possível criar o centro de custo.',
      );
    }

    return errorResponse(
      response.status,
      parsed.data.code,
      parsed.data.message,
      parsed.data.details ?? null,
    );
  }

  const body: unknown = await response.json().catch(() => null);
  const parsed = costCenterSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      502,
      'INVALID_API_RESPONSE',
      'A API retornou uma resposta inválida.',
    );
  }

  return NextResponse.json(parsed.data, { status: 201, headers: NO_STORE });
}
