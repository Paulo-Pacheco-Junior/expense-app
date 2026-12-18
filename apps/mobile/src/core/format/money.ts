const formatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

/**
 * Converte centavos inteiros em texto monetário BRL.
 * A divisão por 100 é apenas exibição; o valor trafega em centavos.
 */
export function formatBrlFromCents(cents: number): string {
  return formatter.format(cents / 100);
}
