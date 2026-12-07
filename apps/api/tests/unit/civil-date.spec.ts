import { describe, expect, it } from 'vitest';
import {
  daysAgoDate,
  expenseDateForSaoPauloMonthDay,
  toCivilNoonUtc,
} from '../../src/common/time/civil-date.js';
import { currentMonthRangeSaoPaulo } from '../../src/modules/dashboard/dashboard.service.js';

describe('toCivilNoonUtc', () => {
  it('normaliza date-only meia-noite UTC para meio-dia UTC do mesmo dia', () => {
    expect(toCivilNoonUtc(new Date('2026-12-01T00:00:00.000Z')).toISOString()).toBe(
      '2026-12-01T12:00:00.000Z',
    );
    expect(toCivilNoonUtc(new Date('2026-12-31T00:00:00.000Z')).toISOString()).toBe(
      '2026-12-31T12:00:00.000Z',
    );
  });
});

describe('daysAgoDate', () => {
  it('atravessa virada de mês e de ano', () => {
    const now = new Date('2026-01-05T18:00:00.000Z');
    expect(daysAgoDate(9, now).toISOString()).toBe('2025-12-27T12:00:00.000Z');
  });
});

describe('expenseDateForSaoPauloMonthDay', () => {
  it('fixa o dia no mês corrente de São Paulo', () => {
    const now = new Date('2026-12-07T18:00:00.000Z');
    const { start, endExclusive } = currentMonthRangeSaoPaulo(now);
    const paid = expenseDateForSaoPauloMonthDay(19, now);
    const pending = expenseDateForSaoPauloMonthDay(1, now);

    expect(pending.getTime()).toBeGreaterThanOrEqual(start.getTime());
    expect(pending.getTime()).toBeLessThan(endExclusive.getTime());
    expect(paid.getTime()).toBeGreaterThanOrEqual(start.getTime());
    expect(paid.getTime()).toBeLessThan(endExclusive.getTime());
  });
});

describe('currentMonthRangeSaoPaulo', () => {
  it('inclui 01/12 e 31/12 ao meio-dia UTC no recorte de dezembro', () => {
    const { start, endExclusive } = currentMonthRangeSaoPaulo(
      new Date('2026-12-15T15:00:00.000Z'),
    );
    const first = new Date('2026-12-01T12:00:00.000Z');
    const last = new Date('2026-12-31T12:00:00.000Z');
    const midnightUtc = new Date('2026-12-01T00:00:00.000Z');

    expect(first.getTime()).toBeGreaterThanOrEqual(start.getTime());
    expect(first.getTime()).toBeLessThan(endExclusive.getTime());
    expect(last.getTime()).toBeGreaterThanOrEqual(start.getTime());
    expect(last.getTime()).toBeLessThan(endExclusive.getTime());
    expect(midnightUtc.getTime()).toBeLessThan(start.getTime());
  });
});
