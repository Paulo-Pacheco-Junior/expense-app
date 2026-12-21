import { z } from 'zod';
import { env } from '@/core/config/env';

const errorBodySchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});

type HttpClientCallbacks = {
  getAccessToken: () => string | null;
  onUnauthorized: (accessToken: string) => void;
};

const noopCallbacks: HttpClientCallbacks = {
  getAccessToken: () => null,
  onUnauthorized: () => undefined,
};

let callbacks = noopCallbacks;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    details: unknown = null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function registerHttpClientCallbacks(
  nextCallbacks: HttpClientCallbacks,
): () => void {
  callbacks = nextCallbacks;

  return () => {
    if (callbacks === nextCallbacks) {
      callbacks = noopCallbacks;
    }
  };
}

export function resetHttpClientCallbacks(): void {
  callbacks = noopCallbacks;
}

type ApiRequestInit = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /**
   * Corpo da requisição. Objetos comuns são serializados como JSON;
   * instâncias de `FormData` (ex.: upload multipart) são passadas
   * diretamente ao `fetch`, sem `Content-Type` — o runtime nativo
   * define o boundary.
   */
  body?: unknown;
  /** Headers extras (ex.: `Idempotency-Key`); nunca sobrescrevem `Authorization`. */
  headers?: Record<string, string>;
  /** Timeout da requisição em ms; default `env.requestTimeoutMs`. */
  timeoutMs?: number;
};

export async function apiRequest<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  init: ApiRequestInit = {},
): Promise<z.infer<Schema>> {
  const accessToken = callbacks.getAccessToken();
  const controller = new AbortController();
  let didTimeout = false;
  const timeout = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, init.timeoutMs ?? env.requestTimeoutMs);
  // `body` vira const local para o narrowing do instanceof valer no
  // ternário do fetch (narrowing por alias não se aplica a propriedade).
  const body = init.body;
  const isFormDataBody = body instanceof FormData;
  // Headers customizados entram primeiro para nunca sobrescrever
  // `Authorization`, que é sempre derivado da sessão.
  const headers: Record<string, string> = { ...init.headers };

  if (isFormDataBody) {
    // Multipart: o boundary é definido pelo runtime; qualquer
    // `Content-Type` vindo do chamador quebraria o upload.
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'content-type') {
        delete headers[key];
      }
    }
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  let response: Response;
  let parsedBody: unknown;
  try {
    response = await fetch(`${env.apiUrl}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body:
        body === undefined
          ? undefined
          : isFormDataBody
            ? body
            : JSON.stringify(body),
      signal: controller.signal,
    });
    parsedBody = await response.json().catch((error: unknown) => {
      if (didTimeout) {
        throw error;
      }
      return null;
    });
  } catch {
    if (didTimeout) {
      throw new ApiError(
        0,
        'TIMEOUT',
        'A operação demorou demais. Tente novamente.',
      );
    }

    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Falha de conexão. Verifique sua internet e tente novamente.',
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 401 && accessToken) {
    callbacks.onUnauthorized(accessToken);
  }

  if (!response.ok) {
    const errorBody = errorBodySchema.safeParse(parsedBody);
    if (errorBody.success) {
      throw new ApiError(
        response.status,
        errorBody.data.code,
        errorBody.data.message,
        errorBody.data.details ?? null,
      );
    }

    throw new ApiError(
      response.status,
      'HTTP_ERROR',
      'Não foi possível concluir a operação.',
    );
  }

  const parsed = schema.safeParse(parsedBody);
  if (!parsed.success) {
    throw new ApiError(
      response.status,
      'INVALID_RESPONSE',
      'A API retornou uma resposta inválida.',
      parsed.error,
    );
  }

  return parsed.data;
}
