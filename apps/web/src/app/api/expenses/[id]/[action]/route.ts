import { expenseSchema, rejectExpenseSchema } from '@expenseapp/shared';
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
import { isTrustedPostOrigin } from '@/lib/csrf';

export const dynamic = 'force-dynamic';

const ROUTE_TAG = 'expenses/action';

const expenseActionSchema = z.enum(['approve', 'reject', 'pay']);

type ExpenseActionRouteContext = {
  params: Promise<{ id: string; action: string }>;
};

export async function PATCH(
  request: Request,
  context: ExpenseActionRouteContext,
) {
  if (!isTrustedPostOrigin(request)) {
    return routeErrorResponse(
      ROUTE_TAG,
      403,
      'CSRF_REJECTED',
      'Origem da requisição não permitida.',
    );
  }

  const token = await readSessionCookie();
  if (!token) {
    return routeUnauthorized(ROUTE_TAG);
  }

  const { id, action } = await context.params;
  const parsedId = z.string().uuid().safeParse(id);
  const parsedAction = expenseActionSchema.safeParse(action);
  if (!parsedId.success || !parsedAction.success) {
    return routeErrorResponse(
      ROUTE_TAG,
      400,
      'VALIDATION_ERROR',
      'Ação inválida.',
    );
  }

  let body: string | undefined;
  if (parsedAction.data === 'reject') {
    const input = rejectExpenseSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!input.success) {
      return routeErrorResponse(
        ROUTE_TAG,
        400,
        'VALIDATION_ERROR',
        'Dados inválidos',
        z.flattenError(input.error),
      );
    }
    body = JSON.stringify(input.data);
  }

  let response: Response;
  try {
    response = await apiFetch(
      `/expenses/${parsedId.data}/${parsedAction.data}`,
      { token, method: 'PATCH', body },
    );
  } catch {
    return routeApiUnavailable(ROUTE_TAG);
  }

  if (!response.ok) {
    return routeUpstreamErrorResponse(ROUTE_TAG, response, {
      fallbackMessage: 'Não foi possível atualizar a despesa.',
    });
  }

  const responseBody: unknown = await response.json().catch(() => null);
  const parsed = expenseSchema.safeParse(responseBody);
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
