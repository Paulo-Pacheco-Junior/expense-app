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
import { expenseDateForSaoPauloMonthDay } from '../src/common/time/civil-date.js';

assertSeedDatabase();

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});
const prisma = new PrismaClient({ adapter });

const JR_SISTEMAS_UUID_PREFIX = '10000000';
const PJDEV_UUID_PREFIX = '20000000';

function assertSeedDatabase(): void {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL ausente. O seed não será executado.');
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Seed recusado em NODE_ENV=production.');
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`DATABASE_URL inválida: ${url}`);
  }

  const database = parsed.pathname.replace(/^\//, '');
  if (database === 'expenseapp_test' || parsed.port === '5433') {
    throw new Error(
      'Seed recusado em expenseapp_test. Use os fixtures de integração.',
    );
  }
}

interface SeedExpenseSpec {
  id: string;
  costCenterCode: string;
  title: string;
  description: string;
  amountCents: number;
  category: ExpenseCategory;
  status: ExpenseStatus;
  monthDay: number;
  rejectionReason?: string;
}

function deterministicUuid(prefix: string, index: number): string {
  const hex = index.toString(16).padStart(12, '0');
  return `${prefix}-0000-4000-8000-${hex}`;
}

async function upsertSeedUser(params: {
  organizationId: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}) {
  const { organizationId, name, email, passwordHash, role } = params;

  return prisma.user.upsert({
    where: { email },
    update: { name, role, organizationId, passwordHash, active: true },
    create: { organizationId, name, email, passwordHash, role },
  });
}

async function seedExpenseWithAudit(params: {
  organizationId: string;
  authorId: string;
  managerId: string;
  costCenterId: string;
  spec: SeedExpenseSpec;
  receiptUrl: string;
}) {
  const {
    organizationId,
    authorId,
    managerId,
    costCenterId,
    spec,
    receiptUrl,
  } = params;

  if (!Number.isInteger(spec.amountCents) || spec.amountCents <= 0) {
    throw new Error(`amountCents inválido na despesa ${spec.id}`);
  }

  const createdAt = expenseDateForSaoPauloMonthDay(spec.monthDay);

  await prisma.$transaction(async (tx) => {
    await tx.expense.upsert({
      where: { id: spec.id },
      update: {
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

    await tx.auditLog.deleteMany({ where: { expenseId: spec.id } });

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

  const jrManager = await upsertSeedUser({
    organizationId: jrSistemas.id,
    name: 'Julia Silva',
    email: 'gestor@jrsistemas.com.br',
    passwordHash,
    role: UserRole.MANAGER,
  });

  const jrEmployees = await Promise.all(
    [
      { name: 'Ana Paula Souza', email: 'ana@jrsistemas.com.br' },
      { name: 'Luiz Santos', email: 'luiz@jrsistemas.com.br' },
      { name: 'Paulo Oliveira', email: 'paulo@jrsistemas.com.br' },
      { name: 'João Pereira', email: 'joao@jrsistemas.com.br' },
    ].map((employee) =>
      upsertSeedUser({
        ...employee,
        organizationId: jrSistemas.id,
        passwordHash,
        role: UserRole.EMPLOYEE,
      }),
    ),
  );

  const jrCostCentersData = [
    { code: 'CC-COM', name: 'Novos Clientes', monthlyBudgetCents: 500000 },
    {
      code: 'CC-OPS',
      name: 'Implantação e Suporte',
      monthlyBudgetCents: 800000,
    },
    { code: 'CC-ADM', name: 'Administrativo', monthlyBudgetCents: 300000 },
  ];

  const jrCostCenters = new Map<string, string>();
  for (const cc of jrCostCentersData) {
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
    jrCostCenters.set(cc.code, saved.id);
  }

  const jrExpenses: SeedExpenseSpec[] = [
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 1),
      costCenterCode: 'CC-COM',
      title: 'Almoço com cliente novo em Goiânia',
      description:
        'Reunião presencial para levantamento de requisitos e início da implantação',
      amountCents: 18590,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.PENDING,
      monthDay: 1,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 2),
      costCenterCode: 'CC-OPS',
      title: 'Combustível para acompanhamento em Aparecida de Goiânia',
      description:
        'Deslocamento da equipe para acompanhamento da implantação do sistema',
      amountCents: 24500,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PENDING,
      monthDay: 2,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 3),
      costCenterCode: 'CC-OPS',
      title: 'Diária de hotel em Anápolis',
      description:
        'Hospedagem da equipe durante implantação e treinamento dos usuários',
      amountCents: 42000,
      category: ExpenseCategory.LODGING,
      status: ExpenseStatus.PENDING,
      monthDay: 3,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 4),
      costCenterCode: 'CC-COM',
      title: 'Café da manhã com prospects em Trindade',
      description:
        'Primeira reunião com grupo interessado em implantação regional',
      amountCents: 6720,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.PENDING,
      monthDay: 26,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 5),
      costCenterCode: 'CC-ADM',
      title: 'Material de escritório para equipe comercial',
      description: 'Pastas, canetas e crachás para visitas a clientes',
      amountCents: 11450,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.PENDING,
      monthDay: 27,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 6),
      costCenterCode: 'CC-ADM',
      title: 'Cabos e adaptadores para demonstrações',
      description:
        'Reposição de equipamentos para apresentações e treinamentos',
      amountCents: 13990,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.APPROVED,
      monthDay: 5,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 7),
      costCenterCode: 'CC-COM',
      title: 'Estacionamento em visita ao cliente',
      description: 'Estacionamento para reunião de acompanhamento em Goiânia',
      amountCents: 9800,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.APPROVED,
      monthDay: 6,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 8),
      costCenterCode: 'CC-OPS',
      title: 'Kit de apresentação para cliente em Itaberaí',
      description: 'Monitor portátil e acessórios para treinamento no local',
      amountCents: 31250,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.APPROVED,
      monthDay: 7,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 9),
      costCenterCode: 'CC-COM',
      title: 'Uber para reunião de kick-off em Aparecida',
      description: 'Traslado do aeroporto ao cliente após voo de conexão',
      amountCents: 5430,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.APPROVED,
      monthDay: 8,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 10),
      costCenterCode: 'CC-OPS',
      title: 'Almoço da equipe de implantação em Anápolis',
      description: 'Refeição durante jornada estendida de treinamento',
      amountCents: 22180,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.APPROVED,
      monthDay: 9,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 11),
      costCenterCode: 'CC-COM',
      title: 'Jantar durante viagem de implantação em Formosa',
      description:
        'Jantar fora do horário comercial após treinamento de usuários',
      amountCents: 29500,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.REJECTED,
      monthDay: 10,
      rejectionReason:
        'Recibo anexado ilegível e sem discriminação dos itens consumidos.',
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 12),
      costCenterCode: 'CC-ADM',
      title: 'Assinatura mensal de estacionamento',
      description: 'Uso recorrente fora do projeto de implantação',
      amountCents: 48000,
      category: ExpenseCategory.OTHER,
      status: ExpenseStatus.REJECTED,
      monthDay: 11,
      rejectionReason:
        'Despesa recorrente deve ser contratada via compras administrativas.',
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 13),
      costCenterCode: 'CC-OPS',
      title: 'Recarga de dados móveis em viagem',
      description: 'Chip pré-pago para suporte remoto em campo sem Wi-Fi',
      amountCents: 8990,
      category: ExpenseCategory.OTHER,
      status: ExpenseStatus.REJECTED,
      monthDay: 12,
      rejectionReason: 'Nota fiscal em nome de pessoa física, não da empresa.',
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 14),
      costCenterCode: 'CC-OPS',
      title: 'Pedágios rota Goiânia-Anápolis',
      description:
        'Viagem da equipe para acompanhamento da implantação em Anápolis',
      amountCents: 16440,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PAID,
      monthDay: 13,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 15),
      costCenterCode: 'CC-COM',
      title: 'Passagem aérea Goiânia-Brasília',
      description:
        'Visita presencial para implantação do software em cliente de Brasília',
      amountCents: 89000,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PAID,
      monthDay: 14,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 16),
      costCenterCode: 'CC-OPS',
      title: 'Hospedagem equipe de instalação em Jataí',
      description: '2 diárias durante implantação e treinamento em Jataí',
      amountCents: 76000,
      category: ExpenseCategory.LODGING,
      status: ExpenseStatus.PAID,
      monthDay: 15,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 17),
      costCenterCode: 'CC-ADM',
      title: 'Impressão e encadernação de guias de uso',
      description:
        'Manuais entregues ao cliente durante implantação em Novo Brasil',
      amountCents: 8550,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.PAID,
      monthDay: 16,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 18),
      costCenterCode: 'CC-COM',
      title: 'Brinde institucional para entrega do projeto',
      description: 'Cestas para equipe do cliente na go-live do sistema',
      amountCents: 15600,
      category: ExpenseCategory.OTHER,
      status: ExpenseStatus.PAID,
      monthDay: 17,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 19),
      costCenterCode: 'CC-OPS',
      title: 'Locação de van para transporte da equipe',
      description:
        'Veículo para deslocamento conjunto em implantação em Catalão',
      amountCents: 38500,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PAID,
      monthDay: 18,
    },
    {
      id: deterministicUuid(JR_SISTEMAS_UUID_PREFIX, 20),
      costCenterCode: 'CC-ADM',
      title: 'Certificados e materiais para workshop interno',
      description: 'Impressão de certificados de treinamento da equipe interna',
      amountCents: 7200,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.PAID,
      monthDay: 19,
    },
  ];

  for (const [index, spec] of jrExpenses.entries()) {
    const costCenterId = jrCostCenters.get(spec.costCenterCode);
    if (!costCenterId) {
      throw new Error(`Centro de custo não encontrado: ${spec.costCenterCode}`);
    }
    const employee = jrEmployees[index % jrEmployees.length];
    if (!employee) {
      throw new Error('Colaborador do seed não encontrado para JrSistemas.');
    }
    const receiptUrl = receiptFixtureUrls[index % receiptFixtureUrls.length];
    if (!receiptUrl) {
      throw new Error('URL de comprovante do seed não encontrada.');
    }

    await seedExpenseWithAudit({
      organizationId: jrSistemas.id,
      authorId: employee.id,
      managerId: jrManager.id,
      costCenterId,
      spec,
      receiptUrl,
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

  const pjManager = await upsertSeedUser({
    organizationId: pjDev.id,
    name: 'Pedro Rodrigues',
    email: 'gestor@pjdev.com.br',
    passwordHash,
    role: UserRole.MANAGER,
  });

  const pjEmployees = await Promise.all(
    [
      { name: 'Carlos Souza', email: 'carlos@pjdev.com.br' },
      { name: 'Lucas Silva', email: 'lucas@pjdev.com.br' },
      { name: 'Adriana Oliveira', email: 'adriana@pjdev.com.br' },
      { name: 'Fernanda Souza', email: 'fernanda@pjdev.com.br' },
      { name: 'Gabriel Souza', email: 'gabriel@pjdev.com.br' },
    ].map((employee) =>
      upsertSeedUser({
        ...employee,
        organizationId: pjDev.id,
        passwordHash,
        role: UserRole.EMPLOYEE,
      }),
    ),
  );

  const pjCostCentersData = [
    {
      code: 'CC-LOG',
      name: 'Implantação Regional',
      monthlyBudgetCents: 1000000,
    },
    { code: 'CC-VND', name: 'Novos Clientes', monthlyBudgetCents: 600000 },
  ];

  const pjCostCenters = new Map<string, string>();
  for (const cc of pjCostCentersData) {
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
    pjCostCenters.set(cc.code, saved.id);
  }

  const pjExpenses: SeedExpenseSpec[] = [
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 1),
      costCenterCode: 'CC-LOG',
      title: 'Combustível para implantação Goiânia-Aparecida',
      description:
        'Deslocamento da equipe técnica para ativação do sistema em Aparecida de Goiânia',
      amountCents: 38000,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PENDING,
      monthDay: 2,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 2),
      costCenterCode: 'CC-VND',
      title: 'Café com novo cliente em Trindade',
      description:
        'Alinhamento de requisitos para implantação do software em Trindade',
      amountCents: 9450,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.PENDING,
      monthDay: 3,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 3),
      costCenterCode: 'CC-VND',
      title: 'Lanche para demo técnica com o cliente',
      description:
        'Coffee break durante apresentação do produto para diretoria',
      amountCents: 12800,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.PENDING,
      monthDay: 4,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 4),
      costCenterCode: 'CC-LOG',
      title: 'Pernoite da equipe de implantação em Luziânia',
      description:
        'Hospedagem para migração de dados e treinamento em Luziânia',
      amountCents: 26500,
      category: ExpenseCategory.LODGING,
      status: ExpenseStatus.APPROVED,
      monthDay: 6,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 5),
      costCenterCode: 'CC-LOG',
      title: 'Equipamentos de suporte para Iporá',
      description:
        'Compra de acessórios para configuração e treinamento no cliente',
      amountCents: 21800,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.APPROVED,
      monthDay: 7,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 6),
      costCenterCode: 'CC-VND',
      title: 'Passagem rodoviária Goiânia-Caldas Novas',
      description: 'Ida e volta para implantação em hotel parceiro',
      amountCents: 14200,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.APPROVED,
      monthDay: 8,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 7),
      costCenterCode: 'CC-LOG',
      title: 'Compra direta de cabo para implantação em Jussara',
      description:
        'Compra direta sem nota fiscal para concluir configuração no cliente',
      amountCents: 11000,
      category: ExpenseCategory.OTHER,
      status: ExpenseStatus.REJECTED,
      monthDay: 9,
      rejectionReason:
        'Documento apresentado é apenas recibo simples sem CNPJ emissor.',
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 8),
      costCenterCode: 'CC-VND',
      title: 'Jantar sem cliente presente',
      description: 'Refeição individual fora da política de representação',
      amountCents: 18900,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.REJECTED,
      monthDay: 10,
      rejectionReason:
        'Despesa pessoal não elegível para reembolso corporativo.',
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 9),
      costCenterCode: 'CC-VND',
      title: 'Táxi para visita ao cliente em Goiânia',
      description:
        'Traslado da equipe até reunião de acompanhamento de implantação',
      amountCents: 7800,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PAID,
      monthDay: 11,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 10),
      costCenterCode: 'CC-VND',
      title: 'Almoço da equipe com novo cliente',
      description: 'Encerramento da fase de descoberta e validação da proposta',
      amountCents: 34200,
      category: ExpenseCategory.FOOD,
      status: ExpenseStatus.PAID,
      monthDay: 12,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 11),
      costCenterCode: 'CC-LOG',
      title: 'Hospedagem para implantação em Rio Verde',
      description:
        '2 noites para acompanhamento da implantação e novos usuários em Rio Verde',
      amountCents: 54000,
      category: ExpenseCategory.LODGING,
      status: ExpenseStatus.PAID,
      monthDay: 13,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 12),
      costCenterCode: 'CC-LOG',
      title: 'Pedágios na rota regional de suporte',
      description: 'Deslocamentos semanais para clientes no entorno de Goiânia',
      amountCents: 9600,
      category: ExpenseCategory.TRANSPORT,
      status: ExpenseStatus.PAID,
      monthDay: 14,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 13),
      costCenterCode: 'CC-VND',
      title: 'Assinatura de ferramenta de prototipação (mês)',
      description: 'Licença temporária para POC com cliente em negociação',
      amountCents: 24900,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.PAID,
      monthDay: 15,
    },
    {
      id: deterministicUuid(PJDEV_UUID_PREFIX, 14),
      costCenterCode: 'CC-LOG',
      title: 'Kit de rede para sala de treinamento',
      description: 'Switch e cabos para ambiente de implantação em campo',
      amountCents: 46750,
      category: ExpenseCategory.SUPPLIES,
      status: ExpenseStatus.PAID,
      monthDay: 16,
    },
  ];

  for (const [index, spec] of pjExpenses.entries()) {
    const costCenterId = pjCostCenters.get(spec.costCenterCode);
    if (!costCenterId) {
      throw new Error(`Centro de custo não encontrado: ${spec.costCenterCode}`);
    }
    const employee = pjEmployees[index % pjEmployees.length];
    if (!employee) {
      throw new Error('Colaborador do seed não encontrado para PjDev.');
    }
    const receiptUrl = receiptFixtureUrls[index % receiptFixtureUrls.length];
    if (!receiptUrl) {
      throw new Error('URL de comprovante do seed não encontrada.');
    }

    await seedExpenseWithAudit({
      organizationId: pjDev.id,
      authorId: employee.id,
      managerId: pjManager.id,
      costCenterId,
      spec,
      receiptUrl,
    });
  }

  console.log('Seed concluído com sucesso:', {
    organizations: [jrSistemas.slug, pjDev.slug],
    users: 2 + jrEmployees.length + pjEmployees.length,
    jrSistemasExpenses: jrExpenses.length,
    pjDevExpenses: pjExpenses.length,
  });
}

main()
  .catch((error) => {
    console.error('Erro ao executar seed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
