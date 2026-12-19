import { ApiError } from './httpClient';

/**
 * Política de retry das queries da API:
 * erros de cliente (4xx) nunca repetem; falhas de rede, timeout e erros
 * de servidor (5xx) recebem uma nova tentativa.
 */
export function shouldRetryApiQuery(
  failureCount: number,
  error: unknown,
): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
    return false;
  }

  return failureCount < 1;
}
