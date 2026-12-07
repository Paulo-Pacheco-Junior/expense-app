const CSV_FORMULA_PREFIX = /^[\t\r\n ]*[=+\-@]|^[\t\r]/;

export const CSV_SEPARATOR = ';';
export const CSV_EXPORT_MAX_ROWS = 10_000;

/**
 * Neutraliza formula injection (=, +, -, @, tab, CR) e escapa RFC 4180.
 * O prefixo ' faz o Excel/LibreOffice tratarem a célula como texto.
 */
export function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? '' : String(value);
  const safe = CSV_FORMULA_PREFIX.test(text) ? `'${text}` : text;

  if (/[";,\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }

  return safe;
}
