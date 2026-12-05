export const TEST_DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5433/expenseapp_test';

export function assertTestDatabase(url = process.env.DATABASE_URL): void {
  if (!url) {
    throw new Error(
      'DATABASE_URL ausente. Os testes de integração só rodam em expenseapp_test:5433.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`DATABASE_URL inválida para os testes: ${url}`);
  }

  const database = parsed.pathname.replace(/^\//, '');
  if (database !== 'expenseapp_test' || parsed.port !== '5433') {
    throw new Error(
      `Recusando testes fora de expenseapp_test:5433 (recebido ${database || '(sem nome)'}:${parsed.port || 'porta padrão'}).`,
    );
  }
}
