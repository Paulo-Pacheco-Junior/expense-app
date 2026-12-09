import type { Server } from 'node:http';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { UserRole } from '../../../src/generated/prisma/client.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';
import { resetTransactionalData } from './test-app.js';

export const PASSWORD = '123456';

export const IDS = {
  orgA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  managerA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  employeeA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  employeeA2: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  ccA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
  orgB: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  managerB: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
  employeeB: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
  ccB: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4',
} as const;

export const EMAILS = {
  managerA: 'qa.gestor.a@expenseapp.test',
  employeeA: 'qa.ana.a@expenseapp.test',
  employeeA2: 'qa.bia.a@expenseapp.test',
  managerB: 'qa.gestor.b@expenseapp.test',
  employeeB: 'qa.carlos.b@expenseapp.test',
} as const;

export interface TenantTokens {
  managerA: string;
  employeeA: string;
  employeeA2: string;
  managerB: string;
  employeeB: string;
}

export function expensePayload(
  costCenterId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    costCenterId,
    title: 'Almoço com cliente',
    description: 'Reunião comercial',
    amountCents: 8550,
    category: 'FOOD',
    expenseDate: new Date().toISOString(),
    receiptUrl: 'http://localhost:3333/uploads/receipts/manual.png',
    ...overrides,
  };
}

export async function seedTenants(prisma: PrismaService): Promise<void> {
  await resetTransactionalData(prisma);

  const passwordHash = await bcrypt.hash(PASSWORD, 4);

  await prisma.organization.upsert({
    where: { id: IDS.orgA },
    update: { name: 'Empresa A', slug: 'qa-empresa-a' },
    create: { id: IDS.orgA, name: 'Empresa A', slug: 'qa-empresa-a' },
  });
  await prisma.organization.upsert({
    where: { id: IDS.orgB },
    update: { name: 'Empresa B', slug: 'qa-empresa-b' },
    create: { id: IDS.orgB, name: 'Empresa B', slug: 'qa-empresa-b' },
  });

  await upsertUser(prisma, {
    id: IDS.managerA,
    organizationId: IDS.orgA,
    name: 'Gestor A',
    email: EMAILS.managerA,
    role: UserRole.MANAGER,
    passwordHash,
  });
  await upsertUser(prisma, {
    id: IDS.employeeA,
    organizationId: IDS.orgA,
    name: 'Ana A',
    email: EMAILS.employeeA,
    role: UserRole.EMPLOYEE,
    passwordHash,
  });
  await upsertUser(prisma, {
    id: IDS.employeeA2,
    organizationId: IDS.orgA,
    name: 'Bia A',
    email: EMAILS.employeeA2,
    role: UserRole.EMPLOYEE,
    passwordHash,
  });
  await upsertUser(prisma, {
    id: IDS.managerB,
    organizationId: IDS.orgB,
    name: 'Gestor B',
    email: EMAILS.managerB,
    role: UserRole.MANAGER,
    passwordHash,
  });
  await upsertUser(prisma, {
    id: IDS.employeeB,
    organizationId: IDS.orgB,
    name: 'Carlos B',
    email: EMAILS.employeeB,
    role: UserRole.EMPLOYEE,
    passwordHash,
  });

  await upsertCostCenter(prisma, {
    id: IDS.ccA,
    organizationId: IDS.orgA,
    name: 'Comercial A',
    code: 'CC-A',
    monthlyBudgetCents: 500_000,
  });
  await upsertCostCenter(prisma, {
    id: IDS.ccB,
    organizationId: IDS.orgB,
    name: 'Comercial B',
    code: 'CC-B',
    monthlyBudgetCents: 800_000,
  });

  await prisma.costCenter.deleteMany({
    where: {
      organizationId: { in: [IDS.orgA, IDS.orgB] },
      id: { notIn: [IDS.ccA, IDS.ccB] },
    },
  });
}

async function upsertUser(
  prisma: PrismaService,
  user: {
    id: string;
    organizationId: string;
    name: string;
    email: string;
    role: UserRole;
    passwordHash: string;
  },
): Promise<void> {
  await prisma.user.upsert({
    where: { id: user.id },
    update: {
      organizationId: user.organizationId,
      name: user.name,
      email: user.email,
      role: user.role,
      passwordHash: user.passwordHash,
      expoPushToken: null,
      active: true,
    },
    create: {
      ...user,
      expoPushToken: null,
      active: true,
    },
  });
}

async function upsertCostCenter(
  prisma: PrismaService,
  costCenter: {
    id: string;
    organizationId: string;
    name: string;
    code: string;
    monthlyBudgetCents: number;
  },
): Promise<void> {
  await prisma.costCenter.upsert({
    where: { id: costCenter.id },
    update: {
      organizationId: costCenter.organizationId,
      name: costCenter.name,
      code: costCenter.code,
      monthlyBudgetCents: costCenter.monthlyBudgetCents,
      active: true,
    },
    create: {
      ...costCenter,
      active: true,
    },
  });
}

export async function login(server: Server, email: string): Promise<string> {
  const response = await request(server)
    .post('/api/v1/auth/login')
    .send({ email, password: PASSWORD });

  if (
    response.status !== 200 ||
    typeof response.body.accessToken !== 'string'
  ) {
    throw new Error(
      `Login de ${email} falhou com ${response.status}: ${JSON.stringify(response.body)}`,
    );
  }

  return response.body.accessToken;
}

export async function loginAll(server: Server): Promise<TenantTokens> {
  const [managerA, employeeA, employeeA2, managerB, employeeB] =
    await Promise.all([
      login(server, EMAILS.managerA),
      login(server, EMAILS.employeeA),
      login(server, EMAILS.employeeA2),
      login(server, EMAILS.managerB),
      login(server, EMAILS.employeeB),
    ]);

  return { managerA, employeeA, employeeA2, managerB, employeeB };
}

export function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}
