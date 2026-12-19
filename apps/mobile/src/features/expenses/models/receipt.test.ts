import { buildReceiptSource } from './receipt';

const baseInput = {
  expenseId: '11111111-1111-4111-8111-111111111111',
  receiptUrl: 'http://localhost:3333/uploads/receipts/comprovante.jpg',
  accessToken: 'token-seguro',
  apiUrl: 'http://localhost:3333/api/v1',
};

describe('buildReceiptSource', () => {
  it('monta a URI autenticada do endpoint por id da despesa', () => {
    expect(buildReceiptSource(baseInput)).toEqual({
      uri: 'http://localhost:3333/api/v1/expenses/11111111-1111-4111-8111-111111111111/receipt',
      headers: { Authorization: 'Bearer token-seguro' },
    });
  });

  it('aceita o comprovante de demonstração da allowlist', () => {
    expect(
      buildReceiptSource({
        ...baseInput,
        receiptUrl: 'http://outra-origem.com/uploads/sample-receipt.png',
      }),
    ).toEqual({
      uri: 'http://localhost:3333/api/v1/expenses/11111111-1111-4111-8111-111111111111/receipt',
      headers: { Authorization: 'Bearer token-seguro' },
    });
  });

  it('retorna null quando o receiptUrl não passa na allowlist', () => {
    expect(
      buildReceiptSource({
        ...baseInput,
        receiptUrl: 'http://localhost:3333/fora/da/pasta/arquivo.pdf',
      }),
    ).toBeNull();
  });

  it('retorna null para uma URL malformada', () => {
    expect(
      buildReceiptSource({ ...baseInput, receiptUrl: 'sem-url-valida' }),
    ).toBeNull();
  });

  it('retorna null quando não há access token', () => {
    expect(buildReceiptSource({ ...baseInput, accessToken: null })).toBeNull();
    expect(buildReceiptSource({ ...baseInput, accessToken: '' })).toBeNull();
  });

  it('retorna null quando a origem da API está vazia', () => {
    expect(buildReceiptSource({ ...baseInput, apiUrl: '' })).toBeNull();
  });
});
