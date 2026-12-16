import { describe, expect, it } from 'vitest';
import {
  isAllowedReceiptUrl,
  resolveReceiptPath,
} from '../../src/common/receipts/receipt-url.js';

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

  it('recusa host externo, credenciais, PDF, traversal e path fora de receipts', () => {
    expect(
      isAllowedReceiptUrl(
        'https://evil.example/uploads/receipts/a.png',
        apiPublicUrl,
      ),
    ).toBe(false);
    expect(
      isAllowedReceiptUrl(
        'http://user:secret@localhost:3333/uploads/receipts/a.png',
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

describe('resolveReceiptPath', () => {
  it('devolve o pathname validado com o Content-Type real', () => {
    expect(
      resolveReceiptPath(
        'http://localhost:3333/uploads/receipts/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1.png',
      ),
    ).toEqual({
      pathname: '/uploads/receipts/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1.png',
      contentType: 'image/png',
    });
    expect(
      resolveReceiptPath('http://localhost:3333/uploads/receipts/recibo.jpeg'),
    ).toEqual({
      pathname: '/uploads/receipts/recibo.jpeg',
      contentType: 'image/jpeg',
    });
    expect(
      resolveReceiptPath('http://localhost:3333/uploads/sample-receipt.webp'),
    ).toEqual({
      pathname: '/uploads/sample-receipt.webp',
      contentType: 'image/webp',
    });
    expect(
      resolveReceiptPath('http://localhost:3333/uploads/sample-receipt.jpg'),
    ).toEqual({
      pathname: '/uploads/sample-receipt.jpg',
      contentType: 'image/jpeg',
    });
  });

  it('resolve o arquivo já gravado mesmo quando a origem difere de API_PUBLIC_URL', () => {
    expect(
      resolveReceiptPath(
        'https://old-domain.example:8443/uploads/receipts/recibo.png',
      ),
    ).toEqual({
      pathname: '/uploads/receipts/recibo.png',
      contentType: 'image/png',
    });
    expect(
      resolveReceiptPath('http://localhost:4444/uploads/sample-receipt.webp'),
    ).toEqual({
      pathname: '/uploads/sample-receipt.webp',
      contentType: 'image/webp',
    });
  });

  it('recusa credenciais embutidas, traversal, extensão inválida e path fora', () => {
    expect(
      resolveReceiptPath(
        'http://user:secret@localhost:3333/uploads/receipts/a.png',
      ),
    ).toBeNull();
    expect(
      resolveReceiptPath(
        'http://localhost:3333/uploads/receipts/../../../etc/passwd.png',
      ),
    ).toBeNull();
    expect(
      resolveReceiptPath('http://localhost:3333/uploads/receipts/a.pdf'),
    ).toBeNull();
    expect(resolveReceiptPath('http://localhost:3333/uploads/%')).toBeNull();
    expect(resolveReceiptPath('recibo.png')).toBeNull();
  });
});
