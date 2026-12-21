import {
  parseReaisToCents as parseReaisToCentsShared,
  type ReaisParseResult as SharedReaisParseResult,
} from '@expenseapp/shared';

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export type ReaisParseResult = SharedReaisParseResult;

const REAIS_PARSE_MESSAGES = {
  invalidMessage: 'Informe o orçamento em reais, com até duas casas decimais.',
  limitMessage: 'Orçamento mensal acima do limite.',
};

/** Formata centavos inteiros em BRL. A divisão por 100 existe só na exibição. */
export function formatBrlFromCents(cents: number): string {
  return brlFormatter.format(cents / 100);
}

/**
 * Converte texto em reais (1.500,00 ou 1500.50) para centavos inteiros.
 * Vazio significa orçamento ausente. Não usa float para montar o valor.
 * A regra vive em `@expenseapp/shared`; aqui ficam as mensagens do
 * orçamento de centro de custo.
 */
export function parseReaisToCents(raw: string): ReaisParseResult {
  return parseReaisToCentsShared(raw, REAIS_PARSE_MESSAGES);
}
