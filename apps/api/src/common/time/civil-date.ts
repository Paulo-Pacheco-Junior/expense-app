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

/** Meio-dia UTC do dia civil em UTC — evita date-only cair no mês anterior em São Paulo. */
export function toCivilNoonUtc(date: Date): Date {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      12,
      0,
      0,
      0,
    ),
  );
}

export function daysAgoDate(daysAgo: number, now = new Date()): Date {
  const target = new Date(now.getTime());
  target.setUTCDate(target.getUTCDate() - daysAgo);
  target.setUTCHours(12, 0, 0, 0);
  return target;
}

/**
 * Dia do mês corrente em America/Sao_Paulo, ao meio-dia UTC do dia civil.
 * Útil para seed/demo: o dashboard do mês sempre enxerga as despesas.
 */
export function expenseDateForSaoPauloMonthDay(
  dayOfMonth: number,
  now = new Date(),
): Date {
  const local = zonedParts(now, TIME_ZONE);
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
  const start = zonedLocalToUtc(
    local.year,
    local.month,
    1,
    0,
    0,
    0,
    TIME_ZONE,
  );
  const daysInMonth = Math.round(
    (endExclusive - start) / (24 * 60 * 60 * 1000),
  );
  const day = Math.min(Math.max(1, dayOfMonth), daysInMonth);
  return new Date(
    zonedLocalToUtc(local.year, local.month, day, 12, 0, 0, TIME_ZONE),
  );
}