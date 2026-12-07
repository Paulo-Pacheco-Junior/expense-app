import { Injectable } from '@nestjs/common';
import type { DashboardSummaryDTO } from '@expenseapp/shared';
import { PrismaService } from '../../prisma/prisma.service.js';

const TIME_ZONE = 'America/Sao_Paulo';

function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

function zonedLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): number {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const asLocal = zonedParts(new Date(utcGuess), timeZone);
  const asUtc = Date.UTC(
    asLocal.year,
    asLocal.month - 1,
    asLocal.day,
    asLocal.hour,
    asLocal.minute,
    asLocal.second,
  );
  return utcGuess - (asUtc - utcGuess);
}

export function currentMonthRangeSaoPaulo(now = new Date()): {
  start: Date;
  endExclusive: Date;
} {
  const local = zonedParts(now, TIME_ZONE);
  const start = zonedLocalToUtc(local.year, local.month, 1, 0, 0, 0, TIME_ZONE);
  const nextMonth = local.month === 12 ? 1 : local.month + 1;
  const nextYear = local.month === 12 ? local.year + 1 : local.year;
  const endExclusive = zonedLocalToUtc(
    nextYear,
    nextMonth,
    1,
    0,
    0,
    0,
    TIME_ZONE,
  );

  return { start: new Date(start), endExclusive: new Date(endExclusive) };
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(
    organizationId: string,
    now = new Date(),
  ): Promise<DashboardSummaryDTO> {
    const { start, endExclusive } = currentMonthRangeSaoPaulo(now);
    const monthFilter = {
      organizationId,
      expenseDate: { gte: start, lt: endExclusive },
    };

    const [totals, spentByCenter] = await Promise.all([
      this.prisma.expense.groupBy({
        by: ['status'],
        where: monthFilter,
        _sum: { amountCents: true },
        _count: { _all: true },
      }),
      this.prisma.expense.groupBy({
        by: ['costCenterId'],
        where: {
          ...monthFilter,
          status: { in: ['APPROVED', 'PAID'] },
        },
        _sum: { amountCents: true },
      }),
    ]);

    const spentMap = new Map(
      spentByCenter.map((row) => [
        row.costCenterId,
        row._sum.amountCents ?? 0,
      ]),
    );

    const costCenters = await this.prisma.costCenter.findMany({
      where: {
        organizationId,
        OR: [
          { active: true },
          { id: { in: [...spentMap.keys()] } },
        ],
      },
      orderBy: { name: 'asc' },
    });

    const pending = totals.find((row) => row.status === 'PENDING');
    const approved = totals.find((row) => row.status === 'APPROVED');
    const paid = totals.find((row) => row.status === 'PAID');

    return {
      pendingCents: pending?._sum.amountCents ?? 0,
      approvedCents: approved?._sum.amountCents ?? 0,
      paidCents: paid?._sum.amountCents ?? 0,
      pendingCount: pending?._count._all ?? 0,
      byCostCenter: costCenters.map((costCenter) => ({
        costCenterId: costCenter.id,
        name: costCenter.name,
        code: costCenter.code,
        monthlyBudgetCents: costCenter.monthlyBudgetCents,
        spentCents: spentMap.get(costCenter.id) ?? 0,
      })),
    };
  }
}
