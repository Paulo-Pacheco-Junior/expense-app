import { afterEach, describe, expect, it } from 'vitest';
import { isSwaggerEnabled } from '../../src/config/swagger.js';

describe('isSwaggerEnabled', () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousFlag = process.env.SWAGGER_ENABLED;

  afterEach(() => {
    process.env.NODE_ENV = previousNodeEnv;
    if (previousFlag === undefined) {
      delete process.env.SWAGGER_ENABLED;
    } else {
      process.env.SWAGGER_ENABLED = previousFlag;
    }
  });

  it('desliga /docs em produção quando a flag não está definida', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SWAGGER_ENABLED;
    expect(isSwaggerEnabled()).toBe(false);
  });

  it('mantém /docs fora de produção', () => {
    process.env.NODE_ENV = 'test';
    delete process.env.SWAGGER_ENABLED;
    expect(isSwaggerEnabled()).toBe(true);
  });

  it('permite ligar em produção só com SWAGGER_ENABLED=true', () => {
    process.env.NODE_ENV = 'production';
    process.env.SWAGGER_ENABLED = 'true';
    expect(isSwaggerEnabled()).toBe(true);
  });
});
