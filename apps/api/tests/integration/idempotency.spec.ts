import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import {
  IDS,
  auth,
  expensePayload,
  loginAll,
  seedTenants,
  type TenantTokens,
} from './helpers/fixtures.js';
import {
  prismaOf,
  resetTransactionalData,
  startTestApp,
} from './helpers/test-app.js';

describe('idempotência no POST de despesas', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let server: Server;
  let tokens: TenantTokens;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = prismaOf(app);
    server = app.getHttpServer() as Server;
    await seedTenants(prisma);
    tokens = await loginAll(server);
  });

  beforeEach(async () => {
    await resetTransactionalData(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('repete a mesma chave em sequência e grava uma despesa', async () => {
    const key = randomUUID();
    const body = expensePayload(IDS.ccA, { title: 'Replay sequencial' });

    const first = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .set('Idempotency-Key', key)
      .send(body);
    const second = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .set('Idempotency-Key', key)
      .send(body);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
    expect(await prisma.expense.count()).toBe(1);

    const stored = await prisma.idempotencyKey.findFirst({ where: { key } });
    expect(stored?.statusCode).toBe(201);
    expect(stored?.responseBody).toMatchObject({ id: first.body.id });
  });

  it('colapsa requisições concorrentes com a mesma chave', async () => {
    const key = randomUUID();
    const body = expensePayload(IDS.ccA, { title: 'Replay concorrente' });
    const send = () =>
      request(server)
        .post('/api/v1/expenses')
        .set(auth(tokens.employeeA))
        .set('Idempotency-Key', key)
        .send(body);

    const [first, second] = await Promise.all([send(), send()]);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.id).toBe(second.body.id);
    expect(await prisma.expense.count()).toBe(1);
  });

  it('isola a chave por organização', async () => {
    const key = randomUUID();
    const createdA = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .set('Idempotency-Key', key)
      .send(expensePayload(IDS.ccA, { title: 'Chave na empresa A' }));
    const createdB = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeB))
      .set('Idempotency-Key', key)
      .send(expensePayload(IDS.ccB, { title: 'Chave na empresa B' }));

    expect(createdA.status).toBe(201);
    expect(createdB.status).toBe(201);
    expect(createdA.body.id).not.toBe(createdB.body.id);
    expect(await prisma.expense.count()).toBe(2);
  });

  it('cria duas despesas quando não há chave', async () => {
    const body = expensePayload(IDS.ccA, { title: 'Sem chave' });
    const first = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send(body);
    const second = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send(body);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.id).not.toBe(second.body.id);
    expect(await prisma.expense.count()).toBe(2);
  });

  it('rejeita a mesma chave com body diferente', async () => {
    const key = randomUUID();
    const first = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .set('Idempotency-Key', key)
      .send(expensePayload(IDS.ccA, { title: 'Original' }));
    const second = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .set('Idempotency-Key', key)
      .send(expensePayload(IDS.ccA, { title: 'Outro título' }));

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('IDEMPOTENCY_PAYLOAD_MISMATCH');
    expect(await prisma.expense.count()).toBe(1);
  });

  it('rejeita a mesma chave usada por outro usuário da organização', async () => {
    const key = randomUUID();
    const first = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .set('Idempotency-Key', key)
      .send(expensePayload(IDS.ccA, { title: 'Da Ana' }));
    const second = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA2))
      .set('Idempotency-Key', key)
      .send(expensePayload(IDS.ccA, { title: 'Da Ana' }));

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('IDEMPOTENCY_PAYLOAD_MISMATCH');
    expect(await prisma.expense.count()).toBe(1);
  });

  it('colapsa concorrência com bodies diferentes em um 201 e um 409', async () => {
    const key = randomUUID();
    const [first, second] = await Promise.all([
      request(server)
        .post('/api/v1/expenses')
        .set(auth(tokens.employeeA))
        .set('Idempotency-Key', key)
        .send(expensePayload(IDS.ccA, { title: 'Alpha' })),
      request(server)
        .post('/api/v1/expenses')
        .set(auth(tokens.employeeA))
        .set('Idempotency-Key', key)
        .send(expensePayload(IDS.ccA, { title: 'Beta' })),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect(await prisma.expense.count()).toBe(1);
  });

  it('repete a chave mesmo se o centro de custo foi desativado', async () => {
    const key = randomUUID();
    const first = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .set('Idempotency-Key', key)
      .send(expensePayload(IDS.ccA, { title: 'Antes de desativar' }));
    expect(first.status).toBe(201);

    await prisma.costCenter.update({
      where: { id: IDS.ccA },
      data: { active: false },
    });

    try {
      const second = await request(server)
        .post('/api/v1/expenses')
        .set(auth(tokens.employeeA))
        .set('Idempotency-Key', key)
        .send(expensePayload(IDS.ccA, { title: 'Antes de desativar' }));

      expect(second.status).toBe(201);
      expect(second.body.id).toBe(first.body.id);
    } finally {
      await prisma.costCenter.update({
        where: { id: IDS.ccA },
        data: { active: true },
      });
    }
  });

  it('recusa chave com mais de 255 caracteres', async () => {
    const response = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .set('Idempotency-Key', 'k'.repeat(256))
      .send(expensePayload(IDS.ccA));

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('IDEMPOTENCY_KEY_TOO_LONG');
    expect(await prisma.expense.count()).toBe(0);
  });
});
