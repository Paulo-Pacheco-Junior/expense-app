import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { EMAILS, IDS, auth, login, seedTenants } from './helpers/fixtures.js';
import { prismaOf, startTestApp } from './helpers/test-app.js';

describe('remoção do push token no logout', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let server: Server;
  let accessToken: string;

  beforeAll(async () => {
    app = await startTestApp();
    prisma = prismaOf(app);
    server = app.getHttpServer() as Server;
    await seedTenants(prisma);
    accessToken = await login(server, EMAILS.employeeA);
  });

  afterAll(async () => {
    await prisma.user.updateMany({
      where: { id: { in: [IDS.employeeA, IDS.employeeA2, IDS.employeeB] } },
      data: { expoPushToken: null },
    });
    await app.close();
  });

  it('exige autenticação e anula somente o token do usuário que saiu', async () => {
    await prisma.user.update({
      where: { id: IDS.employeeA },
      data: { expoPushToken: 'ExponentPushToken[usuario-anterior]' },
    });
    await prisma.user.update({
      where: { id: IDS.employeeA2 },
      data: { expoPushToken: 'ExponentPushToken[outro-usuario]' },
    });

    const unauthorized = await request(server).delete(
      '/api/v1/auth/push-token',
    );
    expect(unauthorized.status).toBe(401);

    const response = await request(server)
      .delete('/api/v1/auth/push-token')
      .set(auth(accessToken));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true });
    const [signedOutUser, otherUser] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: IDS.employeeA },
        select: { expoPushToken: true },
      }),
      prisma.user.findUniqueOrThrow({
        where: { id: IDS.employeeA2 },
        select: { expoPushToken: true },
      }),
    ]);
    expect(signedOutUser.expoPushToken).toBeNull();
    expect(otherUser.expoPushToken).toBe('ExponentPushToken[outro-usuario]');
  });

  it('preserva o token de usuário de outra organização', async () => {
    await prisma.user.update({
      where: { id: IDS.employeeA },
      data: { expoPushToken: 'ExponentPushToken[ana-empresa-a]' },
    });
    await prisma.user.update({
      where: { id: IDS.employeeB },
      data: { expoPushToken: 'ExponentPushToken[carlos-empresa-b]' },
    });

    const response = await request(server)
      .delete('/api/v1/auth/push-token')
      .set(auth(accessToken));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true });
    const [employeeA, employeeB] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: IDS.employeeA },
        select: { expoPushToken: true },
      }),
      prisma.user.findUniqueOrThrow({
        where: { id: IDS.employeeB },
        select: { expoPushToken: true },
      }),
    ]);
    expect(employeeA.expoPushToken).toBeNull();
    expect(employeeB.expoPushToken).toBe('ExponentPushToken[carlos-empresa-b]');

    const employeeBToken = await login(server, EMAILS.employeeB);
    const employeeBResponse = await request(server)
      .delete('/api/v1/auth/push-token')
      .set(auth(employeeBToken));

    expect(employeeBResponse.status).toBe(200);
    expect(employeeBResponse.body).toEqual({ success: true });
    const employeeBAfter = await prisma.user.findUniqueOrThrow({
      where: { id: IDS.employeeB },
      select: { expoPushToken: true },
    });
    expect(employeeBAfter.expoPushToken).toBeNull();
  });

  it('permanece 200 em deleções repetidas do mesmo usuário', async () => {
    const first = await request(server)
      .delete('/api/v1/auth/push-token')
      .set(auth(accessToken));
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ success: true });

    const second = await request(server)
      .delete('/api/v1/auth/push-token')
      .set(auth(accessToken));
    expect(second.status).toBe(200);
    expect(second.body).toEqual({ success: true });
  });
});
