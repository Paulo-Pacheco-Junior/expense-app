import { expenseDetailSchema } from '@expenseapp/shared';
import { NextResponse } from 'next/server';
import { z } from 'zod';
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

const ROUTE_TAG = 'expenses/detail';

type ExpenseRouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: ExpenseRouteContext) {
  const token = await readSessionCookie();
  if (!token) {
    return routeUnauthorized(ROUTE_TAG);
  }

  const { id } = await context.params;
  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) {
    return routeErrorResponse(
      ROUTE_TAG,
      400,
      'VALIDATION_ERROR',
      'Despesa inválida.',
    );
  }

  let response: Response;
  try {
    response = await apiFetch(`/expenses/${parsedId.data}`, { token });
  } catch {
    return routeApiUnavailable(ROUTE_TAG);
  }

  if (!response.ok) {
    return routeUpstreamErrorResponse(ROUTE_TAG, response, {
      fallbackMessage: 'Não foi possível carregar a despesa.',
    });
  }

  const body: unknown = await response.json().catch(() => null);
  const parsed = expenseDetailSchema.safeParse(body);
  if (!parsed.success) {
    return routeErrorResponse(
      ROUTE_TAG,
      502,
      'INVALID_API_RESPONSE',
      'A API retornou uma resposta inválida.',
    );
  }

  return NextResponse.json(parsed.data, { headers: NO_STORE });
}
