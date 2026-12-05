import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import {
  EMAILS,
  IDS,
  auth,
  expensePayload,
  loginAll,
  seedTenants,
  type TenantTokens,
} from './helpers/fixtures.js';
import {
  prismaOf,
  removeReceiptFiles,
  resetTransactionalData,
  startTestApp,
} from './helpers/test-app.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('fluxo de despesas', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let server: Server;
  let tokens: TenantTokens;
  const uploadedUrls: string[] = [];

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
    await removeReceiptFiles(uploadedUrls);
    await app.close();
  });

  it('autentica e devolve o perfil em /auth/me', async () => {
    const response = await request(server)
      .get('/api/v1/auth/me')
      .set(auth(tokens.managerA));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: IDS.managerA,
      email: EMAILS.managerA,
      role: 'MANAGER',
      organization: { id: IDS.orgA, slug: 'qa-empresa-a' },
    });
  });

  it('percorre upload, criação, aprovação, pagamento e auditoria', async () => {
    const upload = await request(server)
      .post('/api/v1/uploads/receipt')
      .set(auth(tokens.employeeA))
      .attach('file', PNG, { filename: 'recibo.png', contentType: 'image/png' });

    expect(upload.status).toBe(201);
    expect(upload.body.receiptUrl).toEqual(expect.any(String));
    uploadedUrls.push(upload.body.receiptUrl as string);

    const created = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send(
        expensePayload(IDS.ccA, {
          title: 'Táxi do aeroporto',
          amountCents: 4500,
          category: 'TRANSPORT',
          receiptUrl: upload.body.receiptUrl,
        }),
      );

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      status: 'PENDING',
      amountCents: 4500,
      organizationId: IDS.orgA,
      userId: IDS.employeeA,
    });

    const approved = await request(server)
      .patch(`/api/v1/expenses/${created.body.id}/approve`)
      .set(auth(tokens.managerA));
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('APPROVED');

    const paid = await request(server)
      .patch(`/api/v1/expenses/${created.body.id}/pay`)
      .set(auth(tokens.managerA));
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe('PAID');

    const detail = await request(server)
      .get(`/api/v1/expenses/${created.body.id}`)
      .set(auth(tokens.managerA));

    expect(detail.status).toBe(200);
    expect(detail.body.auditLogs.map((log: { action: string }) => log.action)).toEqual([
      'CREATED',
      'APPROVED',
      'PAID',
    ]);
    expect(detail.body.auditLogs[0]).toMatchObject({
      fromStatus: null,
      toStatus: 'PENDING',
    });
    expect(detail.body.auditLogs[1]).toMatchObject({
      fromStatus: 'PENDING',
      toStatus: 'APPROVED',
    });
    expect(detail.body.auditLogs[2]).toMatchObject({
      fromStatus: 'APPROVED',
      toStatus: 'PAID',
    });

    const again = await request(server)
      .patch(`/api/v1/expenses/${created.body.id}/pay`)
      .set(auth(tokens.managerA));
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('rejeita com motivo e bloqueia nova transição', async () => {
    const created = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send(expensePayload(IDS.ccA, { title: 'Jantar fora da política' }));

    const rejected = await request(server)
      .patch(`/api/v1/expenses/${created.body.id}/reject`)
      .set(auth(tokens.managerA))
      .send({ reason: 'Sem comprovante legível' });

    expect(rejected.status).toBe(200);
    expect(rejected.body).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'Sem comprovante legível',
    });

    const approve = await request(server)
      .patch(`/api/v1/expenses/${created.body.id}/approve`)
      .set(auth(tokens.managerA));
    expect(approve.status).toBe(409);
    expect(approve.body.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('nega colaborador nas ações de gestor e exige autenticação', async () => {
    const created = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send(expensePayload(IDS.ccA));

    for (const action of ['approve', 'reject', 'pay'] as const) {
      const response = await request(server)
        .patch(`/api/v1/expenses/${created.body.id}/${action}`)
        .set(auth(tokens.employeeA))
        .send(action === 'reject' ? { reason: 'motivo longo' } : undefined);
      expect(response.status).toBe(403);
      expect(response.body.code).toBe('FORBIDDEN');
    }

    const costCenter = await request(server)
      .post('/api/v1/cost-centers')
      .set(auth(tokens.employeeA))
      .send({ name: 'Extra', code: 'CC-EMP', monthlyBudgetCents: 1000 });
    expect(costCenter.status).toBe(403);
    expect(costCenter.body.code).toBe('FORBIDDEN');

    const anonymous = await request(server).get('/api/v1/expenses');
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.code).toBe('UNAUTHORIZED');
  });

  it('valida o body e recusa código de centro de custo repetido', async () => {
    const invalid = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send({ title: 'x' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');

    try {
      const created = await request(server)
        .post('/api/v1/cost-centers')
        .set(auth(tokens.managerA))
        .send({ name: 'Extra QA', code: 'cc-extra', monthlyBudgetCents: 1000 });
      expect(created.status).toBe(201);
      expect(created.body.code).toBe('CC-EXTRA');

      const duplicate = await request(server)
        .post('/api/v1/cost-centers')
        .set(auth(tokens.managerA))
        .send({ name: 'Extra QA 2', code: 'CC-EXTRA', monthlyBudgetCents: 2000 });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.code).toBe('COST_CENTER_CODE_EXISTS');
    } finally {
      await prisma.costCenter.deleteMany({
        where: { organizationId: IDS.orgA, code: 'CC-EXTRA' },
      });
    }
  });

  it('pagina, filtra e busca despesas', async () => {
    await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send(expensePayload(IDS.ccA, { title: 'Item pagina um', amountCents: 100 }));
    const searchable = await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send(
        expensePayload(IDS.ccA, {
          title: 'Busca Almoco Especial',
          amountCents: 200,
        }),
      );
    await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send(expensePayload(IDS.ccA, { title: 'Item pagina tres', amountCents: 300 }));

    await request(server)
      .patch(`/api/v1/expenses/${searchable.body.id}/approve`)
      .set(auth(tokens.managerA));

    const page = await request(server)
      .get('/api/v1/expenses')
      .query({ page: 1, limit: 2 })
      .set(auth(tokens.managerA));
    expect(page.status).toBe(200);
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const filtered = await request(server)
      .get('/api/v1/expenses')
      .query({ status: 'APPROVED' })
      .set(auth(tokens.managerA));
    expect(filtered.body.meta.total).toBe(1);
    expect(filtered.body.data[0].title).toBe('Busca Almoco Especial');

    const search = await request(server)
      .get('/api/v1/expenses')
      .query({ search: 'Especial' })
      .set(auth(tokens.managerA));
    expect(search.body.meta.total).toBe(1);
    expect(search.body.data[0].id).toBe(searchable.body.id);
  });

  it('resume o mês e exporta CSV com BOM', async () => {
    const title = `Relatorio Alfa ${randomUUID()}`;
    await request(server)
      .post('/api/v1/expenses')
      .set(auth(tokens.employeeA))
      .send(expensePayload(IDS.ccA, { title, amountCents: 8550 }));

    const summary = await request(server)
      .get('/api/v1/dashboard/summary')
      .set(auth(tokens.managerA));
    expect(summary.status).toBe(200);
    expect(summary.body.pendingCents).toBe(8550);
    expect(summary.body.pendingCount).toBe(1);
    expect(summary.body.byCostCenter).toEqual([
      expect.objectContaining({
        costCenterId: IDS.ccA,
        code: 'CC-A',
        spentCents: 8550,
      }),
    ]);

    const csv = await request(server)
      .get('/api/v1/expenses/export')
      .set(auth(tokens.managerA));
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.text).toContain(title);
  });
});
