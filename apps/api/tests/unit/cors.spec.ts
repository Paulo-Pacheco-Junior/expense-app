import { afterEach, describe, expect, it } from 'vitest';
import { buildCorsConfig, normalizeOrigin } from '../../src/config/cors.js';

describe('buildCorsConfig', () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousCorsOrigins = process.env.CORS_ORIGINS;

  afterEach(() => {
    process.env.NODE_ENV = previousNodeEnv;
    if (previousCorsOrigins === undefined) {
      delete process.env.CORS_ORIGINS;
    } else {
      process.env.CORS_ORIGINS = previousCorsOrigins;
    }
  });

  it('mantém CORS aberto fora de production', () => {
    const config = buildCorsConfig({
      nodeEnv: 'development',
      corsOrigins: undefined,
    });
    expect(config.origin).toBe(true);
    expect(config.credentials).toBe(false);
  });

  it('em production aceita origem listada, ignorando espaços e barra final', () => {
    const config = buildCorsConfig({
      nodeEnv: 'production',
      corsOrigins: ' https://painel.example ,https://painel.example/ ',
    });
    expect(typeof config.origin).toBe('function');

    const resolve = config.origin as (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean | string) => void,
    ) => void;

    const results: Array<boolean | string | undefined> = [];
    const callback = (_err: Error | null, allow?: boolean | string): void => {
      results.push(allow);
    };

    resolve('https://painel.example', callback);
    expect(results[0]).toBe('https://painel.example');

    results.length = 0;
    resolve('https://painel.example/', callback);
    expect(results[0]).toBe('https://painel.example');
  });

  it('em production com CORS_ORIGINS recusa origem desconhecida e Origin ausente', () => {
    const config = buildCorsConfig({
      nodeEnv: 'production',
      corsOrigins: 'https://painel.example',
    });
    expect(typeof config.origin).toBe('function');

    const resolve = config.origin as (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean | string) => void,
    ) => void;

    const results: Array<boolean | string | undefined> = [];
    const callback = (_err: Error | null, allow?: boolean | string): void => {
      results.push(allow);
    };

    resolve('https://evil.example', callback);
    expect(results[0]).toBe(false);

    results.length = 0;
    resolve(undefined, callback);
    expect(results[0]).toBe(false);
  });

  it('em production sem CORS_ORIGINS fecha o browser', () => {
    const config = buildCorsConfig({
      nodeEnv: 'production',
      corsOrigins: undefined,
    });
    expect(config.origin).toBe(false);
  });

  it('inclui Idempotency-Key nos headers permitidos', () => {
    const config = buildCorsConfig({
      nodeEnv: 'test',
      corsOrigins: undefined,
    });
    expect(config.allowedHeaders).toContain('Idempotency-Key');
    expect(config.allowedHeaders).toEqual(
      expect.arrayContaining([
        'Content-Type',
        'Authorization',
        'Idempotency-Key',
      ]),
    );
  });
});

describe('normalizeOrigin', () => {
  it('remove barras finais e espaços', () => {
    expect(normalizeOrigin('  https://app.example/  ')).toBe(
      'https://app.example',
    );
  });
});
