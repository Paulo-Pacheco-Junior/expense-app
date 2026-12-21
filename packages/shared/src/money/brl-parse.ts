export const REAIS_LIMIT_CENTS = 2_147_483_647;

export type ReaisParseResult =
  { ok: true; cents: number | null } | { ok: false; message: string };

export type ParseReaisToCentsMessages = {
  invalidMessage: string;
  limitMessage: string;
};

/**
 * Converte texto em reais (`85,50`, `1.500,00`, `1500.50`, `R$ 85,50`) em
 * centavos inteiros, sem usar float em nenhum ponto do cálculo. Vazio (ou
 * apenas `R$`) significa valor ausente (`cents: null`); o chamador decide
 * se ausência é erro. As mensagens de formato/limite vêm do chamador para
 * preservar o texto de cada app.
 */
export function parseReaisToCents(
  raw: string,
  { invalidMessage, limitMessage }: ParseReaisToCentsMessages,
): ReaisParseResult {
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
    // `1.500` é milhar; `1.50` é decimal.
    if (right.length === 3) {
      normalized = `${left}${right}`;
    }
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return { ok: false, message: invalidMessage };
  }

  const [whole = '', frac = ''] = normalized.split('.');
  const cents =
    Number.parseInt(whole, 10) * 100 + Number.parseInt(frac.padEnd(2, '0'), 10);

  if (!Number.isSafeInteger(cents) || cents > REAIS_LIMIT_CENTS) {
    return { ok: false, message: limitMessage };
  }

  return { ok: true, cents };
}
