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
