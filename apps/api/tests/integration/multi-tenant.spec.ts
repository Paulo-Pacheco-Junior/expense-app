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

describe('isolamento multi-tenant', () => {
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

  async function createExpense(
    token: string,
    costCenterId: string,
    title: string,
    amountCents: number,
  ) {
    const response = await request(server)
      .post('/api/v1/expenses')
      .set(auth(token))
      .send(expensePayload(costCenterId, { title, amountCents }));
    expect(response.status).toBe(201);
    return response.body as { id: string; title: string };
  }

  it('lista só as despesas da própria organização', async () => {
    await createExpense(tokens.employeeA, IDS.ccA, 'Despesa A', 1000);
    await createExpense(tokens.employeeB, IDS.ccB, 'Despesa B', 2000);

    const listA = await request(server)
      .get('/api/v1/expenses')
      .set(auth(tokens.managerA));
    const listB = await request(server)
      .get('/api/v1/expenses')
      .set(auth(tokens.managerB));

    expect(
      listA.body.data.map((item: { title: string }) => item.title),
    ).toEqual(['Despesa A']);
    expect(
      listB.body.data.map((item: { title: string }) => item.title),
    ).toEqual(['Despesa B']);
  });

  it('responde 404 ao ler ou transicionar despesa de outra empresa', async () => {
    const expense = await createExpense(
      tokens.employeeA,
      IDS.ccA,
      'Sigilosa A',
      3000,
    );

    const read = await request(server)
      .get(`/api/v1/expenses/${expense.id}`)
      .set(auth(tokens.managerB));
    expect(read.status).toBe(404);
    expect(read.body.code).toBe('NOT_FOUND');

    for (const action of ['approve', 'reject', 'pay'] as const) {
      const response = await request(server)
        .patch(`/api/v1/expenses/${expense.id}/${action}`)
        .set(auth(tokens.managerB))
        .send(action === 'reject' ? { reason: 'não é daqui' } : undefined);
      expect(response.status).toBe(404);
      expect(response.body.code).toBe('NOT_FOUND');
    }
  });

  it('esconde a despesa do colega para o colaborador', async () => {
    const expense = await createExpense(
      tokens.employeeA,
      IDS.ccA,
      'Só da Ana',
      1200,
    );

    const response = await request(server)
      .get(`/api/v1/expenses/${expense.id}`)
      .set(auth(tokens.employeeA2));

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('não aceita centro de custo de outra empresa', async () => {
    const response = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send(expensePayload(IDS.ccB, { title: 'Centro alheio' }));

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
    expect(await prisma.expense.count()).toBe(0);
  });

  it('isola centros de custo, dashboard e CSV', async () => {
    await createExpense(tokens.employeeA, IDS.ccA, 'Visivel Empresa A', 1111);
    await createExpense(tokens.employeeB, IDS.ccB, 'Segredo Empresa B', 2222);

    const centersA = await request(server)
      .get('/api/v1/cost-centers')
      .set(auth(tokens.managerA));
    const centersB = await request(server)
      .get('/api/v1/cost-centers')
      .set(auth(tokens.managerB));

    expect(centersA.body.map((item: { code: string }) => item.code)).toEqual([
      'CC-A',
    ]);
    expect(centersB.body.map((item: { code: string }) => item.code)).toEqual([
      'CC-B',
    ]);

    const summaryA = await request(server)
      .get('/api/v1/dashboard/summary')
      .set(auth(tokens.managerA));
    expect(summaryA.status).toBe(200);
    expect(summaryA.body.pendingCents).toBe(1111);
    expect(summaryA.body.pendingCount).toBe(1);
    expect(summaryA.body.approvedCents).toBe(0);
    expect(summaryA.body.byCostCenter).toEqual([
      expect.objectContaining({ code: 'CC-A', spentCents: 0 }),
    ]);

    const csvA = await request(server)
      .get('/api/v1/expenses/export')
      .set(auth(tokens.managerA));
    expect(csvA.status).toBe(200);
    expect(csvA.text).toContain('Visivel Empresa A');
    expect(csvA.text).not.toContain('Segredo Empresa B');
  });
});
