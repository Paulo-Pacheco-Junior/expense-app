import {
  apiErrorSchema,
  listExpensesQuerySchema,
  paginatedExpensesSchema,
} from '@expenseapp/shared';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { serializeListQuery } from '@/app/(app)/expenses/expense-filters';
import { ApiUrlMissingError, apiFetch } from '@/lib/api-server';
import { readSessionCookie } from '@/lib/auth-cookie';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const QUERY_KEYS = [
  'page',
  'limit',
  'status',
  'costCenterId',
  'search',
] as const;

function errorResponse(
  status: number,
  code: string,
  message: string,
  details: unknown = null,
) {
  console.error(`[expenses] list status=${status} code=${code}`);
  return NextResponse.json(
    { code, message, details },
    { status, headers: NO_STORE },
  );
}

function readListQuery(request: Request) {
  const url = new URL(request.url);
  const raw: Partial<Record<(typeof QUERY_KEYS)[number], string>> = {};
  for (const key of QUERY_KEYS) {
    const value = url.searchParams.get(key);
    if (value) {
      raw[key] = value;
    }
  }
  return listExpensesQuerySchema.safeParse(raw);
}

export async function GET(request: Request) {
  const token = await readSessionCookie();
  if (!token) {
    return errorResponse(401, 'UNAUTHORIZED', 'Sessão expirada.');
  }

  const input = readListQuery(request);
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
    response = await apiFetch(`/expenses?${serializeListQuery(input.data)}`, {
      token,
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

    if (response.status === 401) {
      return errorResponse(401, 'UNAUTHORIZED', 'Sessão expirada.');
    }

    const body: unknown = await response.json().catch(() => null);
    const parsed = apiErrorSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(
        response.status,
        'BAD_REQUEST',
        'Não foi possível listar as despesas.',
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
  const parsed = paginatedExpensesSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      502,
      'INVALID_API_RESPONSE',
      'A API retornou uma resposta inválida.',
    );
  }

  return NextResponse.json(parsed.data, { headers: NO_STORE });
}
