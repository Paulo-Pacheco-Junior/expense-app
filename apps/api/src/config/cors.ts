export type CorsConfig = {
  origin:
    | boolean
    | string
    | string[]
    | ((
        requestOrigin: string | undefined,
        callback: (err: Error | null, allow?: boolean | string) => void,
      ) => void);
  allowedHeaders: string[];
  credentials: boolean;
};

const ALLOWED_HEADERS = [
  'Content-Type',
  'Authorization',
  'Idempotency-Key',
] as const;

export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

function parseCorsOrigins(corsOrigins: string): string[] {
  return corsOrigins
    .split(',')
    .map(normalizeOrigin)
    .filter((origin) => origin.length > 0);
}

export function buildCorsConfig(options: {
  nodeEnv: string | undefined;
  corsOrigins: string | undefined;
}): CorsConfig {
  const base = {
    allowedHeaders: [...ALLOWED_HEADERS],
    credentials: false,
  } satisfies Pick<CorsConfig, 'allowedHeaders' | 'credentials'>;

  if (options.nodeEnv !== 'production') {
    return {
      ...base,
      origin: true,
    };
  }

  const rawOrigins = options.corsOrigins?.trim();
  if (!rawOrigins) {
    return {
      ...base,
      origin: false,
    };
  }

  const allowed = new Set(parseCorsOrigins(rawOrigins));

  return {
    ...base,
    origin: (requestOrigin, callback) => {
      if (!requestOrigin) {
        callback(null, false);
        return;
      }

      const normalized = normalizeOrigin(requestOrigin);
      if (allowed.has(normalized)) {
        callback(null, normalized);
        return;
      }

      callback(null, false);
    },
  };
}
