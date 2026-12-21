import { parseReaisToCents, type ReaisParseResult } from '@expenseapp/shared';

const formatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export type BrlParseResult = ReaisParseResult;

const BRL_PARSE_MESSAGES = {
  invalidMessage: 'Informe o valor em reais, com até duas casas decimais.',
  limitMessage: 'Valor acima do limite permitido.',
};

/**
 * Converte centavos inteiros em texto monetário BRL.
 * A divisão por 100 é apenas exibição; o valor trafega em centavos.
 */
export function formatBrlFromCents(cents: number): string {
  return formatter.format(cents / 100);
}

/**
 * Converte texto em reais (`85,50`, `1.500,00`, `1500.50`, `R$ 85,50`) em
 * centavos inteiros, sem usar float em nenhum ponto do cálculo. Vazio (ou
 * apenas `R$`) significa valor ausente (`cents: null`); o chamador decide
 * se ausência é erro. A regra vive em `@expenseapp/shared`; aqui ficam as
 * mensagens do fluxo de despesa.
 */
export function parseBrlToCents(raw: string): BrlParseResult {
  return parseReaisToCents(raw, BRL_PARSE_MESSAGES);
}
