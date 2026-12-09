import 'server-only';

const DEFAULT_API_URL = 'http://localhost:3333/api/v1';
const REQUEST_TIMEOUT_MS = 8_000;

export class ApiUrlMissingError extends Error {
  constructor() {
    super('API_URL é obrigatória em produção.');
    this.name = 'ApiUrlMissingError';
  }
}

export function getApiUrl(): string {
  const configured = process.env.API_URL?.trim();
  if (!configured) {
    if (process.env.NODE_ENV === 'production') {
      throw new ApiUrlMissingError();
    }
    return DEFAULT_API_URL;
  }
  return configured.replace(/\/+$/, '');
}

type ApiFetchInit = {
  method?: string;
  body?: string;
  token?: string;
};

export async function apiFetch(
  path: string,
  init: ApiFetchInit = {},
): Promise<Response> {
  const headers = new Headers();
  if (init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (init.token) {
    headers.set('Authorization', `Bearer ${init.token}`);
  }

  return fetch(`${getApiUrl()}${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body,
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}
