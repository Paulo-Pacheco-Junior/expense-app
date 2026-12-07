import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './helpers/test-app.js';

describe('Swagger', () => {
  let app: NestExpressApplication;
  let server: Server;

  beforeAll(async () => {
    app = await startTestApp();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app.close();
  });

  it('serve a UI em /docs', async () => {
    const response = await request(server).get('/docs');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/html/);
    expect(response.text).toContain('swagger');
    expect(response.headers['content-security-policy']).toContain(
      "default-src 'self'",
    );
  });

  it('publica o documento OpenAPI com bearer', async () => {
    const response = await request(server).get('/docs-json');

    expect(response.status).toBe(200);
    expect(response.body.openapi).toEqual(expect.any(String));

    const schemes = response.body.components?.securitySchemes as
      | Record<string, { type?: string; scheme?: string }>
      | undefined;
    expect(schemes).toBeTruthy();
    expect(
      Object.values(schemes ?? {}).some(
        (scheme) => scheme.type === 'http' && scheme.scheme === 'bearer',
      ),
    ).toBe(true);

    const paths = response.body.paths as Record<string, unknown>;
    expect(paths['/api/v1/expenses']).toBeTruthy();
    const post = paths['/api/v1/expenses'] as {
      post?: { requestBody?: unknown };
    };
    expect(post.post?.requestBody).toBeTruthy();
  });
});
