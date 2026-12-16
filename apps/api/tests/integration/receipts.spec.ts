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
  removeReceiptFiles,
  resetTransactionalData,
  startTestApp,
} from './helpers/test-app.js';

const API_PUBLIC_URL = 'http://localhost:3333';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('comprovante da despesa (GET /api/v1/expenses/:id/receipt)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let server: Server;
  let tokens: TenantTokens;
  let sharedReceiptUrl: string;
  const uploadedUrls: string[] = [];

  beforeAll(async () => {
    app = await startTestApp();
    prisma = prismaOf(app);
    server = app.getHttpServer() as Server;
    await seedTenants(prisma);
    tokens = await loginAll(server);

    const upload = await request(server)
      .post('/api/v1/uploads/receipt')
      .set(auth(tokens.employeeA))
      .attach('file', PNG, {
        filename: 'recibo.png',
        contentType: 'image/png',
      });
    expect(upload.status).toBe(201);
    sharedReceiptUrl = upload.body.receiptUrl as string;
    uploadedUrls.push(sharedReceiptUrl);
  });

  beforeEach(async () => {
    await resetTransactionalData(prisma);
  });

  afterAll(async () => {
    await removeReceiptFiles(uploadedUrls);
    await app.close();
  });

  async function createExpense(
    token: string,
    receiptUrl: string,
    title: string,
  ): Promise<string> {
    const response = await request(server)
      .post('/api/v1/expenses')
      .set(auth(token))
      .send(
        expensePayload(IDS.ccA, {
          title,
          receiptUrl,
        }),
      );
    expect(response.status).toBe(201);
    return response.body.id as string;
  }

  it('gestor lê o comprovante da despesa da organização', async () => {
    const expenseId = await createExpense(
      tokens.employeeA,
      sharedReceiptUrl,
      'Táxi com recibo anexado',
    );

    const response = await request(server)
      .get(`/api/v1/expenses/${expenseId}/receipt`)
      .set(auth(tokens.managerA));

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^image\/png/);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(Buffer.compare(response.body as Buffer, PNG)).toBe(0);
  });

  it('colaborador lê o próprio comprovante e recebe 404 no do colega', async () => {
    const expenseId = await createExpense(
      tokens.employeeA,
      sharedReceiptUrl,
      'Recibo da Ana',
    );

    const own = await request(server)
      .get(`/api/v1/expenses/${expenseId}/receipt`)
      .set(auth(tokens.employeeA));
    expect(own.status).toBe(200);
    expect(own.headers['content-type']).toMatch(/^image\/png/);
    expect(Buffer.compare(own.body as Buffer, PNG)).toBe(0);

    const colleagues = await request(server)
      .get(`/api/v1/expenses/${expenseId}/receipt`)
      .set(auth(tokens.employeeA2));
    expect(colleagues.status).toBe(404);
    expect(colleagues.body.code).toBe('NOT_FOUND');
  });

  it('gestor de outra organização recebe 404', async () => {
    const expenseId = await createExpense(
      tokens.employeeA,
      sharedReceiptUrl,
      'Recibo sigiloso da empresa A',
    );

    const response = await request(server)
      .get(`/api/v1/expenses/${expenseId}/receipt`)
      .set(auth(tokens.managerB));

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('exige sessão válida', async () => {
    const anonymous = await request(server).get(
      '/api/v1/expenses/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10/receipt',
    );
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.code).toBe('UNAUTHORIZED');
  });

  it('lê o comprovante de demonstração gravado pelo seed em png e jpg', async () => {
    const pngExpenseId = await createExpense(
      tokens.employeeA,
      `${API_PUBLIC_URL}/uploads/sample-receipt.png`,
      'Demo PNG',
    );
    const jpgExpenseId = await createExpense(
      tokens.employeeA,
      `${API_PUBLIC_URL}/uploads/sample-receipt.jpg`,
      'Demo JPG',
    );

    const png = await request(server)
      .get(`/api/v1/expenses/${pngExpenseId}/receipt`)
      .set(auth(tokens.managerA));
    expect(png.status).toBe(200);
    expect(png.headers['content-type']).toMatch(/^image\/png/);
    expect(png.body.length).toBeGreaterThan(0);

    const jpg = await request(server)
      .get(`/api/v1/expenses/${jpgExpenseId}/receipt`)
      .set(auth(tokens.managerA));
    expect(jpg.status).toBe(200);
    expect(jpg.headers['content-type']).toMatch(/^image\/jpeg/);
    expect(jpg.body.length).toBeGreaterThan(0);
  });

  it('lê o comprovante local mesmo quando a origem gravada difere do API_PUBLIC_URL atual', async () => {
    const legacyReceiptUrl = `https://old-domain.example:8443${new URL(sharedReceiptUrl).pathname}`;
    const expense = await prisma.expense.create({
      data: {
        organizationId: IDS.orgA,
        userId: IDS.employeeA,
        costCenterId: IDS.ccA,
        title: 'Recibo de domínio antigo',
        description: 'URL gravada quando API_PUBLIC_URL usava outra origem',
        amountCents: 1500,
        category: 'FOOD',
        status: 'PENDING',
        expenseDate: new Date(),
        receiptUrl: legacyReceiptUrl,
      },
    });

    const response = await request(server)
      .get(`/api/v1/expenses/${expense.id}/receipt`)
      .set(auth(tokens.managerA));

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^image\/png/);
    expect(Buffer.compare(response.body as Buffer, PNG)).toBe(0);
  });

  it('recusa receiptUrl gravado com credenciais embutidas', async () => {
    const pathname = new URL(sharedReceiptUrl).pathname;
    const expense = await prisma.expense.create({
      data: {
        organizationId: IDS.orgA,
        userId: IDS.employeeA,
        costCenterId: IDS.ccA,
        title: 'Recibo com credenciais',
        description: 'Gravado direto no banco com credenciais na URL',
        amountCents: 1000,
        category: 'FOOD',
        status: 'PENDING',
        expenseDate: new Date(),
        receiptUrl: `http://user:secret@localhost:3333${pathname}`,
      },
    });

    const response = await request(server)
      .get(`/api/v1/expenses/${expense.id}/receipt`)
      .set(auth(tokens.managerA));

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('recusa path traversal gravado direto no banco', async () => {
    const expense = await prisma.expense.create({
      data: {
        organizationId: IDS.orgA,
        userId: IDS.employeeA,
        costCenterId: IDS.ccA,
        title: 'Recibo malicioso',
        description: 'Gravado direto no banco com URL de traversal',
        amountCents: 1000,
        category: 'FOOD',
        status: 'PENDING',
        expenseDate: new Date(),
        receiptUrl: `${API_PUBLIC_URL}/uploads/receipts/../../../etc/passwd.png`,
      },
    });

    const response = await request(server)
      .get(`/api/v1/expenses/${expense.id}/receipt`)
      .set(auth(tokens.managerA));

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('devolve 404 quando o arquivo não existe no disco', async () => {
    const expenseId = await createExpense(
      tokens.employeeA,
      `${API_PUBLIC_URL}/uploads/receipts/${randomUUID()}.png`,
      'Recibo perdido',
    );

    const response = await request(server)
      .get(`/api/v1/expenses/${expenseId}/receipt`)
      .set(auth(tokens.managerA));

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('não devolve mais os bytes pela URL direta antiga', async () => {
    const uploaded = await request(server)
      .get(new URL(sharedReceiptUrl).pathname)
      .set(auth(tokens.managerA));

    expect(uploaded.status).toBe(404);
    expect(uploaded.headers['content-type'] ?? '').not.toMatch(/^image\//);

    const sample = await request(server)
      .get('/uploads/sample-receipt.png')
      .set(auth(tokens.managerA));

    expect(sample.status).toBe(404);
    expect(sample.headers['content-type'] ?? '').not.toMatch(/^image\//);
  });
});
