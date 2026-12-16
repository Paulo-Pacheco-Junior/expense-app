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

const ROUTE_TAG = 'expenses/receipt';

const RECEIPT_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

type ExpenseReceiptRouteContext = {
  params: Promise<{ id: string }>;
};

function fallbackErrorCode(status: number): string {
  switch (status) {
    case 404:
      return 'NOT_FOUND';
    case 403:
      return 'FORBIDDEN';
    case 400:
    case 422:
      return 'VALIDATION_ERROR';
    default:
      return 'UPSTREAM_ERROR';
  }
}

export async function GET(
  _request: Request,
  context: ExpenseReceiptRouteContext,
) {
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
    response = await apiFetch(`/expenses/${parsedId.data}/receipt`, { token });
  } catch {
    return routeApiUnavailable(ROUTE_TAG);
  }

  if (!response.ok) {
    return routeUpstreamErrorResponse(ROUTE_TAG, response, {
      fallbackMessage: 'Não foi possível carregar o comprovante.',
      fallbackCode: fallbackErrorCode,
    });
  }

  const contentType = response.headers
    .get('content-type')
    ?.split(';', 1)[0]
    ?.trim()
    ?.toLowerCase();
  if (!contentType || !RECEIPT_CONTENT_TYPES.has(contentType)) {
    return routeErrorResponse(
      ROUTE_TAG,
      502,
      'INVALID_API_RESPONSE',
      'A API retornou um comprovante inválido.',
    );
  }

  return new NextResponse(await response.arrayBuffer(), {
    headers: {
      ...NO_STORE,
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
