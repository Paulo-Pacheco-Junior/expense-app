const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const INT32_MAX = 2_147_483_647;

export type ReaisParseResult =
  { ok: true; cents: number | null } | { ok: false; message: string };

/** Formata centavos inteiros em BRL. A divisão por 100 existe só na exibição. */
export function formatBrlFromCents(cents: number): string {
  return brlFormatter.format(cents / 100);
}

/**
 * Converte texto em reais (1.500,00 ou 1500.50) para centavos inteiros.
 * Vazio significa orçamento ausente. Não usa float para montar o valor.
 */
export function parseReaisToCents(raw: string): ReaisParseResult {
  const sanitized = raw.trim().replace(/\s+/g, '').replace(/^R\$/i, '');
  if (!sanitized) {
    return { ok: true, cents: null };
  }

  let normalized = sanitized;
  const hasComma = normalized.includes(',');
  const dotCount = normalized.split('.').length - 1;

  if (hasComma) {
    normalized = normalized.replaceAll('.', '').replace(',', '.');
  } else if (dotCount > 1) {
    normalized = normalized.replaceAll('.', '');
  } else if (dotCount === 1) {
    const [left, right = ''] = normalized.split('.');
    // 1.500 é milhar; 1.50 é decimal.
    if (right.length === 3) {
      normalized = `${left}${right}`;
    }
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return {
      ok: false,
      message: 'Informe o orçamento em reais, com até duas casas decimais.',
    };
  }

  const [whole, frac = ''] = normalized.split('.');
  const cents =
    Number.parseInt(whole, 10) * 100 + Number.parseInt(frac.padEnd(2, '0'), 10);

  if (!Number.isSafeInteger(cents) || cents > INT32_MAX) {
    return { ok: false, message: 'Orçamento mensal acima do limite.' };
  }

  return { ok: true, cents };
}
