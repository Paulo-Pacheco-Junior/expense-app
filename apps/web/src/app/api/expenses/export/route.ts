import { exportExpensesQuerySchema } from '@expenseapp/shared';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { serializeExportQuery } from '@/app/(app)/expenses/expense-filters';
import {
  NO_STORE,
  routeApiUnavailable,
  routeErrorResponse,
  routeUnauthorized,
  routeUpstreamErrorResponse,
} from '@/lib/api-route-errors';
import { apiFetch } from '@/lib/api-server';
import { readSessionCookie } from '@/lib/auth-cookie';

export const dynamic = 'force-dynamic';

const ROUTE_TAG = 'expenses/export';

const QUERY_KEYS = ['status', 'costCenterId', 'search'] as const;

function readExportQuery(request: Request) {
  const url = new URL(request.url);
  const raw: Partial<Record<(typeof QUERY_KEYS)[number], string>> = {};
  for (const key of QUERY_KEYS) {
    const value = url.searchParams.get(key);
    if (value) {
      raw[key] = value;
    }
  }
  return exportExpensesQuerySchema.safeParse(raw);
}

export async function GET(request: Request) {
  const token = await readSessionCookie();
  if (!token) {
    return routeUnauthorized(ROUTE_TAG);
  }

  const input = readExportQuery(request);
  if (!input.success) {
    return routeErrorResponse(
      ROUTE_TAG,
      400,
      'VALIDATION_ERROR',
      'Dados inválidos',
      z.flattenError(input.error),
    );
  }

  let response: Response;
  try {
    const query = serializeExportQuery(input.data);
    response = await apiFetch(`/expenses/export${query ? `?${query}` : ''}`, {
      token,
    });
  } catch {
    return routeApiUnavailable(ROUTE_TAG);
  }

  if (!response.ok) {
    return routeUpstreamErrorResponse(ROUTE_TAG, response, {
      fallbackMessage: 'Não foi possível exportar as despesas.',
    });
  }

  const contentType = response.headers.get('content-type');
  if (!contentType?.toLowerCase().includes('text/csv')) {
    return routeErrorResponse(
      ROUTE_TAG,
      502,
      'INVALID_API_RESPONSE',
      'A API retornou um arquivo inválido.',
    );
  }

  const headers = new Headers(NO_STORE);
  headers.set('Content-Type', contentType);
  headers.set(
    'Content-Disposition',
    response.headers.get('content-disposition') ??
      'attachment; filename="despesas.csv"',
  );

  return new NextResponse(await response.arrayBuffer(), { headers });
}
