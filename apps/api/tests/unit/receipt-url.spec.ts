import { describe, expect, it } from 'vitest';
import { isAllowedReceiptUrl } from '../../src/common/receipts/receipt-url.js';

const apiPublicUrl = 'http://localhost:3333';

describe('isAllowedReceiptUrl', () => {
  it('aceita comprovante local com extensão de imagem', () => {
    expect(
      isAllowedReceiptUrl(
        'http://localhost:3333/uploads/receipts/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1.png',
        apiPublicUrl,
      ),
    ).toBe(true);
    expect(
      isAllowedReceiptUrl(
        'http://localhost:3333/uploads/sample-receipt.jpg',
        apiPublicUrl,
      ),
    ).toBe(true);
  });

  it('recusa host externo, PDF, traversal e path fora de receipts', () => {
    expect(
      isAllowedReceiptUrl(
        'https://evil.example/uploads/receipts/a.png',
        apiPublicUrl,
      ),
    ).toBe(false);
    expect(
      isAllowedReceiptUrl(
        'http://localhost:3333/uploads/receipts/a.pdf',
        apiPublicUrl,
      ),
    ).toBe(false);
    expect(
      isAllowedReceiptUrl(
        'http://localhost:3333/uploads/receipts/../secret.png',
        apiPublicUrl,
      ),
    ).toBe(false);
    expect(
      isAllowedReceiptUrl('http://localhost:3333/uploads/%', apiPublicUrl),
    ).toBe(false);
  });
});
