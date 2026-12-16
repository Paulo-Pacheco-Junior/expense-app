import { describe, expect, it } from 'vitest';
import { allowedReceiptPathname } from '../src/receipts/receipt-url.js';

describe('allowedReceiptPathname', () => {
  it('aceita comprovantes em receipts e o comprovante de demonstração', () => {
    expect(
      allowedReceiptPathname(
        'http://localhost:3333/uploads/receipts/recibo.png',
      ),
    ).toBe('/uploads/receipts/recibo.png');
    expect(
      allowedReceiptPathname(
        'https://old-domain.example/uploads/receipts/recibo.jpeg',
      ),
    ).toBe('/uploads/receipts/recibo.jpeg');
    expect(
      allowedReceiptPathname(
        'http://localhost:3333/uploads/sample-receipt.webp',
      ),
    ).toBe('/uploads/sample-receipt.webp');
  });

  it('rejeita URL inválida, relativa, credenciais, traversal e extensão não permitida', () => {
    expect(allowedReceiptPathname('recibo.png')).toBeNull();
    expect(
      allowedReceiptPathname('http://localhost:3333/uploads/%'),
    ).toBeNull();
    expect(
      allowedReceiptPathname(
        'http://user:secret@localhost:3333/uploads/receipts/recibo.png',
      ),
    ).toBeNull();
    expect(
      allowedReceiptPathname(
        'http://localhost:3333/uploads/receipts/../recibo.png',
      ),
    ).toBeNull();
    expect(
      allowedReceiptPathname(
        'http://localhost:3333/uploads/receipts/sub/recibo.png',
      ),
    ).toBeNull();
    expect(
      allowedReceiptPathname(
        'http://localhost:3333/uploads/receipts/recibo.pdf',
      ),
    ).toBeNull();
    expect(
      allowedReceiptPathname('http://localhost:3333/outra/recibo.png'),
    ).toBeNull();
  });
});
