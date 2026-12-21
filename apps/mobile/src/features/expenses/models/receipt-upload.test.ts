import {
  MAX_RECEIPT_BYTES,
  resolveReceiptFile,
  type ReceiptAsset,
} from './receipt-upload';

const JPEG_ASSET: ReceiptAsset = {
  uri: 'file:///cache/foto.jpg',
  fileName: 'IMG_0001.jpg',
  fileSize: 1024,
  mimeType: 'image/jpeg',
};

describe('resolveReceiptFile', () => {
  it('aceita jpeg/png/webp reportados pelo picker', () => {
    expect(resolveReceiptFile(JPEG_ASSET)).toEqual({
      status: 'ok',
      file: {
        uri: 'file:///cache/foto.jpg',
        name: 'IMG_0001.jpg',
        type: 'image/jpeg',
      },
    });
    expect(
      resolveReceiptFile({ ...JPEG_ASSET, mimeType: 'image/png' }),
    ).toEqual({
      status: 'ok',
      file: expect.objectContaining({ type: 'image/png' }),
    });
    expect(
      resolveReceiptFile({ ...JPEG_ASSET, mimeType: 'IMAGE/WEBP' }),
    ).toEqual({
      status: 'ok',
      file: expect.objectContaining({ type: 'image/webp' }),
    });
  });

  it('deriva o MIME da extensão quando o picker não reporta', () => {
    expect(
      resolveReceiptFile({
        uri: 'file:///cache/foto.png',
        fileName: 'foto.png',
        fileSize: 10,
        mimeType: null,
      }),
    ).toEqual({
      status: 'ok',
      file: expect.objectContaining({ type: 'image/png' }),
    });
    expect(
      resolveReceiptFile({
        uri: 'file:///cache/foto.jpeg',
        fileSize: 10,
        mimeType: undefined,
      }),
    ).toEqual({
      status: 'ok',
      file: expect.objectContaining({ type: 'image/jpeg' }),
    });
  });

  it('rejeita MIME fora da allowlist mesmo com extensão válida', () => {
    expect(
      resolveReceiptFile({ ...JPEG_ASSET, mimeType: 'image/heic' }),
    ).toEqual({
      status: 'error',
      message: 'Formato não suportado. Use JPEG, PNG ou WebP.',
    });
    expect(
      resolveReceiptFile({ ...JPEG_ASSET, mimeType: 'image/gif' }),
    ).toEqual({
      status: 'error',
      message: 'Formato não suportado. Use JPEG, PNG ou WebP.',
    });
    expect(
      resolveReceiptFile({ ...JPEG_ASSET, mimeType: 'application/pdf' }),
    ).toEqual({
      status: 'error',
      message: 'Formato não suportado. Use JPEG, PNG ou WebP.',
    });
  });

  it('rejeita MIME e extensão desconhecidos', () => {
    expect(
      resolveReceiptFile({ uri: 'file:///cache/arquivo', mimeType: null }),
    ).toEqual({
      status: 'error',
      message: 'Formato não suportado. Use JPEG, PNG ou WebP.',
    });
  });

  it('normaliza nome sem extensão coerente para comprovante.<ext>', () => {
    expect(
      resolveReceiptFile({
        uri: 'file:///cache/HEIC foto',
        fileName: 'foto heic.jpg',
        fileSize: 10,
        mimeType: 'image/webp',
      }),
    ).toEqual({
      status: 'ok',
      file: expect.objectContaining({
        name: 'comprovante.webp',
        type: 'image/webp',
      }),
    });
    expect(
      resolveReceiptFile({
        uri: 'file:///cache/img.jpg',
        fileName: null,
        fileSize: 10,
        mimeType: 'image/jpeg',
      }),
    ).toEqual({
      status: 'ok',
      file: expect.objectContaining({ name: 'comprovante.jpg' }),
    });
    // `.jpeg` é coerente com `image/jpeg`.
    expect(
      resolveReceiptFile({
        uri: 'file:///cache/img.jpeg',
        fileName: 'img.jpeg',
        fileSize: 10,
        mimeType: 'image/jpeg',
      }),
    ).toEqual({
      status: 'ok',
      file: expect.objectContaining({ name: 'img.jpeg' }),
    });
    // Nome com caminho é sanitizado para o basename.
    expect(
      resolveReceiptFile({
        uri: 'file:///cache/x.jpg',
        fileName: '/pasta/secreta/x.png',
        fileSize: 10,
        mimeType: 'image/png',
      }),
    ).toEqual({
      status: 'ok',
      file: expect.objectContaining({ name: 'x.png' }),
    });
  });

  it('aceita exatamente 5 MB e rejeita acima do limite', () => {
    expect(
      resolveReceiptFile({ ...JPEG_ASSET, fileSize: MAX_RECEIPT_BYTES }),
    ).toEqual({ status: 'ok', file: expect.anything() });
    expect(
      resolveReceiptFile({ ...JPEG_ASSET, fileSize: MAX_RECEIPT_BYTES + 1 }),
    ).toEqual({
      status: 'error',
      message: 'O comprovante deve ter no máximo 5 MB.',
    });
  });

  it('rejeita arquivo vazio e aceita fileSize ausente', () => {
    expect(resolveReceiptFile({ ...JPEG_ASSET, fileSize: 0 })).toEqual({
      status: 'error',
      message: 'Arquivo inválido. Escolha outra imagem.',
    });
    expect(resolveReceiptFile({ ...JPEG_ASSET, fileSize: undefined })).toEqual({
      status: 'ok',
      file: expect.anything(),
    });
  });
});
