import { apiErrorSchema } from '@expenseapp/shared';
import { NextResponse } from 'next/server';

export const NO_STORE = { 'Cache-Control': 'no-store' } as const;

/**
 * Resposta JSON de erro com `Cache-Control: no-store` e log padronizado
 * `[tag] status=<status> code=<code>` para depuração no servidor Next.
 */
export function routeErrorResponse(
  tag: string,
  status: number,
  code: string,
  message: string,
  details: unknown = null,
) {
  console.error(`[${tag}] status=${status} code=${code}`);
  return NextResponse.json(
    { code, message, details },
    { status, headers: NO_STORE },
  );
}

/** Falha ao contatar a API (API_URL ausente, rede, etc.). */
export function routeApiUnavailable(tag: string) {
  return routeErrorResponse(tag, 503, 'API_UNAVAILABLE', 'API indisponível.');
}

/** Sessão ausente/expirada no cookie do gestor. */
export function routeUnauthorized(tag: string) {
  return routeErrorResponse(tag, 401, 'UNAUTHORIZED', 'Sessão expirada.');
}

/**
 * Traduz a resposta de erro da API: 5xx vira 503 `API_UNAVAILABLE`, 401 vira
 * `UNAUTHORIZED` e os demais status preservam código e mensagem do `ApiError`
 * upstream — ou caem no fallback informado quando o corpo é inválido.
 */
export async function routeUpstreamErrorResponse(
  tag: string,
  response: Response,
  options: {
    fallbackMessage: string;
    fallbackCode?: (status: number) => string;
  },
) {
  if (response.status >= 500) {
    return routeApiUnavailable(tag);
  }
  if (response.status === 401) {
    return routeUnauthorized(tag);
  }

  const body: unknown = await response.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(body);
  if (!parsed.success) {
    return routeErrorResponse(
      tag,
      response.status,
      options.fallbackCode?.(response.status) ?? 'BAD_REQUEST',
      options.fallbackMessage,
    );
  }

  return routeErrorResponse(
    tag,
    response.status,
    parsed.data.code,
    parsed.data.message,
    parsed.data.details ?? null,
  );
}
