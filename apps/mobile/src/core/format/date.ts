const INVALID_LABEL = '—';

/** Fuso padrão do produto, igual ao painel web. */
const TIME_ZONE = 'America/Sao_Paulo';

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: TIME_ZONE,
});

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: TIME_ZONE,
});

function isValidDate(value: string): boolean {
  const date = new Date(value);
  return !Number.isNaN(date.getTime());
}

/**
 * Formata um timestamp ISO em `dd/MM/yyyy` no fuso de São Paulo.
 * Retorna `'—'` quando o valor não é uma data válida.
 */
export function formatDateFromIso(value: string): string {
  if (!isValidDate(value)) {
    return INVALID_LABEL;
  }
  return dateFormatter.format(new Date(value));
}

/**
 * Formata um timestamp ISO em `dd/MM/yyyy, HH:mm` no fuso de São Paulo.
 * Retorna `'—'` quando o valor não é uma data válida.
 */
export function formatDateTimeFromIso(value: string): string {
  if (!isValidDate(value)) {
    return INVALID_LABEL;
  }
  return dateTimeFormatter.format(new Date(value));
}

/** Extrai os componentes de uma data em um fuso arbitrário, sem depender de `Date` local. */
function getDateParts(
  date: Date,
  timeZone: string,
): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).formatToParts(date);
  const get = (type: string): number =>
    Number.parseInt(parts.find((part) => part.type === type)?.value ?? '0', 10);

  return { year: get('year'), month: get('month'), day: get('day') };
}

/**
 * Dia civil (`YYYY-MM-DD`) de um instante no fuso informado. Útil para
 * default de formulário: `2026-12-17T02:00:00Z` é `2026-12-16` em SP.
 */
export function getCivilDate(date: Date, timeZone: string = TIME_ZONE): string {
  const { year, month, day } = getDateParts(date, timeZone);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Hoje (`YYYY-MM-DD`) no fuso de São Paulo, injetável para testes. */
export function getTodayCivilDate(now: Date = new Date()): string {
  return getCivilDate(now);
}

const CIVIL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Valida o formato `YYYY-MM-DD` e o calendário real (ex.: rejeita `2026-02-30`). */
export function isValidCivilDate(civilDate: string): boolean {
  if (!CIVIL_DATE_PATTERN.test(civilDate)) {
    return false;
  }
  const [year, month, day] = civilDate
    .split('-')
    .map((part) => Number.parseInt(part, 10));
  const utc = new Date(Date.UTC(year, month - 1, day));

  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

/** Formata um dia civil `YYYY-MM-DD` em `dd/MM/yyyy` sem depender de `Date`. */
export function formatCivilDatePtBr(civilDate: string): string {
  if (!isValidCivilDate(civilDate)) {
    return INVALID_LABEL;
  }
  const [year, month, day] = civilDate.split('-');
  return `${day}/${month}/${year}`;
}

/**
 * Converte um dia civil no timestamp UTC de meio-dia que a API usa como
 * `expenseDate` (o dia civil fica imune a fuso na serialização).
 */
export function toExpenseDateUtcNoon(civilDate: string): Date {
  return new Date(`${civilDate}T12:00:00.000Z`);
}

/** Componentes locais de um `Date` do picker como dia civil `YYYY-MM-DD`. */
export function pickerDateToCivilDate(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `Date` local de meio-dia para inicializar o picker a partir do dia civil. */
export function civilDateToPickerDate(civilDate: string): Date {
  const [year, month, day] = civilDate
    .split('-')
    .map((part) => Number.parseInt(part, 10));
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}
