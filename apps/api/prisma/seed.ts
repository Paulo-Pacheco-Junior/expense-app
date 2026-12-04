import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  AuditAction,
  ExpenseCategory,
  ExpenseStatus,
  PrismaClient,
  UserRole,
} from '../src/generated/prisma/client.js';
import bcrypt from 'bcryptjs';

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});
const prisma = new PrismaClient({ adapter });

interface SeedExpenseSpec {
  id: string;
  costCenterCode: string;
  title: string;
  description: string;
  amountCents: number;
  category: ExpenseCategory;
  status: ExpenseStatus;
  daysAgo: number;
  rejectionReason?: string;
}

function daysAgoDate(daysAgo: number): Date {
  const now = new Date();
  const target = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      Math.max(1, now.getUTCDate() - daysAgo),
      12,
      0,
      0,
    ),
  );
  return target;
}

function deterministicUuid(prefix: string, index: number): string {
  const hex = index.toString(16).padStart(12, '0');
  return `${prefix}-0000-4000-8000-${hex}`;
}

async function seedExpenseWithAudit(params: {
  organizationId: string;
  authorId: string;
  managerId: string;
  costCenterId: string;
  spec: SeedExpenseSpec;
  receiptUrl: string;
}) {
  const { organizationId, authorId, managerId, costCenterId, spec, receiptUrl } =
    params;

  const createdAt = daysAgoDate(spec.daysAgo);

  await prisma.$transaction(async (tx) => {
    await tx.expense.upsert({
      where: { id: spec.id },
      update: {
        title: spec.title,
        description: spec.description,
        amountCents: spec.amountCents,
        category: spec.category,
        status: spec.status,
        expenseDate: createdAt,
        receiptUrl,
        rejectionReason: spec.rejectionReason ?? null,
        costCenterId,
      },
      create: {
        id: spec.id,
        organizationId,
        userId: authorId,
        costCenterId,
        title: spec.title,
        description: spec.description,
        amountCents: spec.amountCents,
        category: spec.category,
        status: spec.status,
        expenseDate: createdAt,
        receiptUrl,
        rejectionReason: spec.rejectionReason ?? null,
        createdAt,
      },
    });

    const existingLogs = await tx.auditLog.count({
      where: { expenseId: spec.id },
    });

    if (existingLogs > 0) {
      return;
    }

    const logs: Array<{
      organizationId: string;
      expenseId: string;
      actorId: string;
      action: AuditAction;
      fromStatus: ExpenseStatus | null;
      toStatus: ExpenseStatus;
      note: string | null;
      createdAt: Date;
    }> = [
        {
          organizationId,
          expenseId: spec.id,
          actorId: authorId,
          action: AuditAction.CREATED,
          fromStatus: null,
          toStatus: ExpenseStatus.PENDING,
          note: 'Despesa registrada pelo colaborador',
          createdAt,
        },
      ];

    if (
      spec.status === ExpenseStatus.APPROVED ||
      spec.status === ExpenseStatus.PAID
    ) {
      logs.push({
        organizationId,
        expenseId: spec.id,
        actorId: managerId,
        action: AuditAction.APPROVED,
        fromStatus: ExpenseStatus.PENDING,
        toStatus: ExpenseStatus.APPROVED,
        note: 'Comprovante conferido e despesa aprovada',
        createdAt: new Date(createdAt.getTime() + 60 * 60 * 1000),
      });
    }

    if (spec.status === ExpenseStatus.REJECTED) {
      logs.push({
        organizationId,
        expenseId: spec.id,
        actorId: managerId,
        action: AuditAction.REJECTED,
        fromStatus: ExpenseStatus.PENDING,
        toStatus: ExpenseStatus.REJECTED,
        note: spec.rejectionReason ?? 'Despesa rejeitada pelo gestor',
        createdAt: new Date(createdAt.getTime() + 60 * 60 * 1000),
      });
    }

    if (spec.status === ExpenseStatus.PAID) {
      logs.push({
        organizationId,
        expenseId: spec.id,
        actorId: managerId,
        action: AuditAction.PAID,
        fromStatus: ExpenseStatus.APPROVED,
        toStatus: ExpenseStatus.PAID,
        note: 'Reembolso pago via transferência bancária',
        createdAt: new Date(createdAt.getTime() + 2 * 60 * 60 * 1000),
      });
    }

    await tx.auditLog.createMany({ data: logs });
  });
}

async function main() {
  const passwordHash = await bcrypt.hash('123456', 10);
  const receiptBaseUrl =
    process.env.API_PUBLIC_URL?.replace(/\/$/, '') || 'http://localhost:3333';
  const receiptFixtureUrls = [
    `${receiptBaseUrl}/uploads/sample-receipt.png`,
    `${receiptBaseUrl}/uploads/sample-receipt.jpg`,
    `${receiptBaseUrl}/uploads/sample-receipt.pdf`,
  ];

  // Empresa 1: desenvolvimento de software e implantação de sistemas
  const jrSistemas = await prisma.organization.upsert({
    where: { slug: 'jr-sistemas' },
    update: { name: 'JrSistemas Goiás Ltda' },
    create: {
      name: 'JrSistemas Goiás Ltda',
      slug: 'jr-sistemas',
    },
  });

  const tfManager = await prisma.user.upsert({
    where: { email: 'gestor@jrsistemas.com.br' },
    update: {
      name: 'Marcos Pereira',
      role: UserRole.MANAGER,
      organizationId: jrSistemas.id,
      active: true,
    },
    create: {
      organizationId: jrSistemas.id,
      name: 'Marcos Pereira',
      email: 'gestor@jrsistemas.com.br',
      passwordHash,
      role: UserRole.MANAGER,
    },
  });

  const tfEmployee = await prisma.user.upsert({
    where: { email: 'ana@jrsistemas.com.br' },
    update: {
      name: 'Ana Paula Souza',
      role: UserRole.EMPLOYEE,
      organizationId: jrSistemas.id,
      active: true,
    },
    create: {
      organizationId: jrSistemas.id,
      name: 'Ana Paula Souza',
      email: 'ana@jrsistemas.com.br',
      passwordHash,
      role: UserRole.EMPLOYEE,
    },
  });

  const tfCostCentersData = [
    { code: 'CC-COM', name: 'Novos Clientes', monthlyBudgetCents: 500000 },
    { code: 'CC-OPS', name: 'Implantação e Suporte', monthlyBudgetCents: 800000 },
    { code: 'CC-ADM', name: 'Administrativo', monthlyBudgetCents: 300000 },
  ];

  const tfCostCenters = new Map<string, string>();
  for (const cc of tfCostCentersData) {
    const saved = await prisma.costCenter.upsert({
      where: {
        organizationId_code: {
          organizationId: jrSistemas.id,
          code: cc.code,
        },
      },
      update: {
        name: cc.name,
        monthlyBudgetCents: cc.monthlyBudgetCents,
        active: true,
      },
      create: {
        organizationId: jrSistemas.id,
        code: cc.code,
        name: cc.name,
        monthlyBudgetCents: cc.monthlyBudgetCents,
      },
    });
    tfCostCenters.set(cc.code, saved.id);
  }

  const tfExpenses: SeedExpenseSpec[] = [
    {
      id: deterministicUuid('10000000', 1),
      costCenterCode: 'CC-COM',
      title: 'Almoço com cliente novo em Goiânia',
      description: 'Reunião presencial para levantamento de requisitos e início da implantação',
      amountCents: 18590,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.PENDING,
      daysAgo: 0,
    },
    {
      id: deterministicUuid('10000000', 2),
      costCenterCode: 'CC-OPS',
      title: 'Combustível para acompanhamento em Aparecida de Goiânia',
      description: 'Deslocamento da equipe para acompanhamento da implantação do sistema',
      amountCents: 24500,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PENDING,
      daysAgo: 1,
    },
    {
      id: deterministicUuid('10000000', 3),
      costCenterCode: 'CC-OPS',
      title: 'Diária de hotel em Anápolis',
      description: 'Hospedagem da equipe durante implantação e treinamento dos usuários',
      amountCents: 42000,
      category: ExpenseCategory.LODGING,
      status: ExpenseStatus.PENDING,
      daysAgo: 1,
    },
    {
      id: deterministicUuid('10000000', 4),
      costCenterCode: 'CC-ADM',
      title: 'Cabos e adaptadores para demonstrações',
      description: 'Reposição de equipamentos para apresentações e treinamentos',
      amountCents: 13990,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.APPROVED,
      daysAgo: 2,
    },
    {
      id: deterministicUuid('10000000', 5),
      costCenterCode: 'CC-COM',
      title: 'Estacionamento em visita ao cliente',
      description: 'Estacionamento para reunião de acompanhamento em Goiânia',
      amountCents: 9800,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.APPROVED,
      daysAgo: 3,
    },
    {
      id: deterministicUuid('10000000', 6),
      costCenterCode: 'CC-OPS',
      title: 'Kit de apresentação para cliente em Itaberaí',
      description: 'Monitor portátil e acessórios para treinamento no local',
      amountCents: 31250,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.APPROVED,
      daysAgo: 4,
    },
    {
      id: deterministicUuid('10000000', 7),
      costCenterCode: 'CC-COM',
      title: 'Jantar durante viagem de implantação em Formosa',
      description: 'Jantar fora do horário comercial após treinamento de usuários',
      amountCents: 29500,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.REJECTED,
      daysAgo: 5,
      rejectionReason:
        'Recibo anexado ilegível e sem discriminação dos itens consumidos.',
    },
    {
      id: deterministicUuid('10000000', 8),
      costCenterCode: 'CC-ADM',
      title: 'Assinatura mensal de estacionamento',
      description: 'Uso recorrente fora do projeto de implantação',
      amountCents: 48000,
      category: ExpenseCategory.OTHER,
      status: ExpenseStatus.REJECTED,
      daysAgo: 6,
      rejectionReason:
        'Despesa recorrente deve ser contratada via compras administrativas.',
    },
    {
      id: deterministicUuid('10000000', 9),
      costCenterCode: 'CC-OPS',
      title: 'Pedágios rota Goiânia-Anápolis',
      description: 'Viagem da equipe para acompanhamento da implantação em Anápolis',
      amountCents: 16440,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PAID,
      daysAgo: 7,
    },
    {
      id: deterministicUuid('10000000', 10),
      costCenterCode: 'CC-COM',
      title: 'Passagem aérea Goiânia-Brasília',
      description: 'Visita presencial para implantação do software em cliente de Brasília',
      amountCents: 89000,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PAID,
      daysAgo: 8,
    },
    {
      id: deterministicUuid('10000000', 11),
      costCenterCode: 'CC-OPS',
      title: 'Hospedagem equipe de instalação em Jataí',
      description: '2 diárias durante implantação e treinamento em Jataí',
      amountCents: 76000,
      category: ExpenseCategory.LODGING,
      status: ExpenseStatus.PAID,
      daysAgo: 9,
    },
    {
      id: deterministicUuid('10000000', 12),
      costCenterCode: 'CC-ADM',
      title: 'Impressão e encadernação de guias de uso',
      description: 'Manuais entregues ao cliente durante implantação em Novo Brasil',
      amountCents: 8550,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.PAID,
      daysAgo: 10,
    },
  ];

  for (const [index, spec] of tfExpenses.entries()) {
    const costCenterId = tfCostCenters.get(spec.costCenterCode);
    if (!costCenterId) continue;

    await seedExpenseWithAudit({
      organizationId: jrSistemas.id,
      authorId: tfEmployee.id,
      managerId: tfManager.id,
      costCenterId,
      spec,
      receiptUrl: receiptFixtureUrls[index % receiptFixtureUrls.length],
    });
  }

  // Empresa 2: soluções de software e implantação para novos clientes
  const pjDev = await prisma.organization.upsert({
    where: { slug: 'pjdev' },
    update: { name: 'PjDev Software Goiás S.A.' },
    create: {
      name: 'PjDev Software Goiás S.A.',
      slug: 'pjdev',
    },
  });

  const nlManager = await prisma.user.upsert({
    where: { email: 'gestor@pjdev.com.br' },
    update: {
      name: 'Fernanda Ribeiro',
      role: UserRole.MANAGER,
      organizationId: pjDev.id,
      active: true,
    },
    create: {
      organizationId: pjDev.id,
      name: 'Fernanda Ribeiro',
      email: 'gestor@pjdev.com.br',
      passwordHash,
      role: UserRole.MANAGER,
    },
  });

  const nlEmployee = await prisma.user.upsert({
    where: { email: 'carlos@pjdev.com.br' },
    update: {
      name: 'Carlos Eduardo Rocha',
      role: UserRole.EMPLOYEE,
      organizationId: pjDev.id,
      active: true,
    },
    create: {
      organizationId: pjDev.id,
      name: 'Carlos Eduardo Rocha',
      email: 'carlos@pjdev.com.br',
      passwordHash,
      role: UserRole.EMPLOYEE,
    },
  });

  const nlCostCentersData = [
    { code: 'CC-LOG', name: 'Implantação Regional', monthlyBudgetCents: 1000000 },
    { code: 'CC-VND', name: 'Novos Clientes', monthlyBudgetCents: 600000 },
  ];

  const nlCostCenters = new Map<string, string>();
  for (const cc of nlCostCentersData) {
    const saved = await prisma.costCenter.upsert({
      where: {
        organizationId_code: {
          organizationId: pjDev.id,
          code: cc.code,
        },
      },
      update: {
        name: cc.name,
        monthlyBudgetCents: cc.monthlyBudgetCents,
        active: true,
      },
      create: {
        organizationId: pjDev.id,
        code: cc.code,
        name: cc.name,
        monthlyBudgetCents: cc.monthlyBudgetCents,
      },
    });
    nlCostCenters.set(cc.code, saved.id);
  }

  const nlExpenses: SeedExpenseSpec[] = [
    {
      id: deterministicUuid('20000000', 1),
      costCenterCode: 'CC-LOG',
      title: 'Combustível para implantação Goiânia-Aparecida',
      description: 'Deslocamento da equipe técnica para ativação do sistema em Aparecida de Goiânia',
      amountCents: 38000,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PENDING,
      daysAgo: 0,
    },
    {
      id: deterministicUuid('20000000', 2),
      costCenterCode: 'CC-VND',
      title: 'Café com novo cliente em Trindade',
      description: 'Alinhamento de requisitos para implantação do software em Trindade',
      amountCents: 9450,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.PENDING,
      daysAgo: 1,
    },
    {
      id: deterministicUuid('20000000', 3),
      costCenterCode: 'CC-LOG',
      title: 'Pernoite da equipe de implantação em Luziânia',
      description: 'Hospedagem para migração de dados e treinamento em Luziânia',
      amountCents: 26500,
      category: ExpenseCategory.LODGING,
      status: ExpenseStatus.APPROVED,
      daysAgo: 2,
    },
    {
      id: deterministicUuid('20000000', 4),
      costCenterCode: 'CC-LOG',
      title: 'Equipamentos de suporte para Iporá',
      description: 'Compra de acessórios para configuração e treinamento no cliente',
      amountCents: 21800,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.APPROVED,
      daysAgo: 3,
    },
    {
      id: deterministicUuid('20000000', 5),
      costCenterCode: 'CC-VND',
      title: 'Táxi para visita ao cliente em Goiânia',
      description: 'Traslado da equipe até reunião de acompanhamento de implantação',
      amountCents: 7800,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PAID,
      daysAgo: 4,
    },
    {
      id: deterministicUuid('20000000', 6),
      costCenterCode: 'CC-VND',
      title: 'Almoço da equipe com novo cliente',
      description: 'Encerramento da fase de descoberta e validação da proposta',
      amountCents: 34200,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.PAID,
      daysAgo: 6,
    },
    {
      id: deterministicUuid('20000000', 7),
      costCenterCode: 'CC-LOG',
      title: 'Compra direta de cabo para implantação em Jussara',
      description: 'Compra direta sem nota fiscal para concluir configuração no cliente',
      amountCents: 11000,
      category: ExpenseCategory.OTHER,
      status: ExpenseStatus.REJECTED,
      daysAgo: 7,
      rejectionReason:
        'Documento apresentado é apenas recibo simples sem CNPJ emissor.',
    },
    {
      id: deterministicUuid('20000000', 8),
      costCenterCode: 'CC-VND',
      title: 'Hospedagem para implantação em Rio Verde',
      description: '2 noites para acompanhamento da implantação e novos usuários em Rio Verde',
      amountCents: 54000,
      category: ExpenseCategory.LODGING,
      status: ExpenseStatus.PAID,
      daysAgo: 8,
    },
  ];

  for (const [index, spec] of nlExpenses.entries()) {
    const costCenterId = nlCostCenters.get(spec.costCenterCode);
    if (!costCenterId) continue;

    await seedExpenseWithAudit({
      organizationId: pjDev.id,
      authorId: nlEmployee.id,
      managerId: nlManager.id,
      costCenterId,
      spec,
      receiptUrl: receiptFixtureUrls[index % receiptFixtureUrls.length],
    });
  }

  console.log('Seed concluído com sucesso:', {
    organizations: [jrSistemas.slug, pjDev.slug],
    jrSistemasExpenses: tfExpenses.length,
    pjDevExpenses: nlExpenses.length,
  });
}

main()
  .catch((error) => {
    console.error('Erro ao executar seed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
