import { ApiError, registerHttpClientCallbacks } from '@/core/api/httpClient';
import { buildReceiptFile } from '../testing/fixtures';
import { receiptUploadRepository } from './ReceiptUploadRepository';

/**
 * Mockamos `globalThis.fetch` (e espiamos `FormData.prototype.append`)
 * para exercitar o `httpClient` multipart de ponta a ponta. O Jest/Node
 * não reproduz o transporte nativo — o multipart real só é coberto em
 * validação manual no aparelho.
 */

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const originalFetch = globalThis.fetch;

beforeAll(() => {
  globalThis.fetch = jest.fn() as unknown as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = originalFetch;
});

afterEach(() => {
  jest.useRealTimers();
});

const mockFetch = () => jest.mocked(globalThis.fetch as jest.Mock);

const API_BASE = 'http://localhost:3333/api/v1';

const RECEIPT_URL = 'http://localhost:3333/uploads/receipts/comprovante.jpg';

describe('receiptUploadRepository.uploadReceipt', () => {
  it('envia FormData com campo file, sem Content-Type manual', async () => {
    const appendSpy = jest.spyOn(FormData.prototype, 'append');
    mockFetch().mockResolvedValue(jsonResponse({ receiptUrl: RECEIPT_URL }));

    const result =
      await receiptUploadRepository.uploadReceipt(buildReceiptFile());

    expect(result).toEqual({ receiptUrl: RECEIPT_URL });
    expect(appendSpy).toHaveBeenCalledWith(
      'file',
      expect.objectContaining({
        uri: 'file:///cache/comprovante.jpg',
        name: 'comprovante.jpg',
        type: 'image/jpeg',
      }),
    );
    const [url, init] = mockFetch().mock.calls[0]!;
    expect(url).toBe(`${API_BASE}/uploads/receipt`);
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.headers['Content-Type']).toBeUndefined();
    appendSpy.mockRestore();
  });

  it('mantém o Authorization da sessão no multipart', async () => {
    const unregister = registerHttpClientCallbacks({
      getAccessToken: () => 'token-sessao',
      onUnauthorized: jest.fn(),
    });
    mockFetch().mockResolvedValue(jsonResponse({ receiptUrl: RECEIPT_URL }));

    await receiptUploadRepository.uploadReceipt(buildReceiptFile());

    const init = mockFetch().mock.calls[0]![1]!;
    expect(init.headers.Authorization).toBe('Bearer token-sessao');
    unregister();
  });

  it('rejeita com ApiError quando a resposta viola o schema', async () => {
    mockFetch().mockResolvedValue(jsonResponse({ receiptUrl: '' }));

    await expect(
      receiptUploadRepository.uploadReceipt(buildReceiptFile()),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('propaga o envelope 400 INVALID_FILE_TYPE', async () => {
    mockFetch().mockResolvedValue(
      jsonResponse(
        {
          code: 'INVALID_FILE_TYPE',
          message: 'Formato de arquivo não suportado.',
        },
        400,
      ),
    );

    await expect(
      receiptUploadRepository.uploadReceipt(buildReceiptFile()),
    ).rejects.toEqual(
      expect.objectContaining({
        status: 400,
        code: 'INVALID_FILE_TYPE',
        message: 'Formato de arquivo não suportado.',
      }),
    );
  });

  it('propaga o envelope 413 FILE_TOO_LARGE', async () => {
    mockFetch().mockResolvedValue(
      jsonResponse(
        {
          code: 'FILE_TOO_LARGE',
          message: 'O comprovante deve ter no máximo 5 MB',
        },
        413,
      ),
    );

    await expect(
      receiptUploadRepository.uploadReceipt(buildReceiptFile()),
    ).rejects.toEqual(
      expect.objectContaining({ status: 413, code: 'FILE_TOO_LARGE' }),
    );
  });

  it('usa timeout de 60 s no upload multipart', async () => {
    jest.useFakeTimers();
    let requestSignal: AbortSignal | null = null;
    mockFetch().mockImplementation((_input, init) => {
      requestSignal = init?.signal ?? null;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    const settled = jest.fn();
    const request = receiptUploadRepository.uploadReceipt(buildReceiptFile());
    void request.then(
      () => settled('resolved'),
      () => settled('rejected'),
    );

    await jest.advanceTimersByTimeAsync(10_000);
    expect(requestSignal).not.toBeNull();
    expect(requestSignal!.aborted).toBe(false);
    expect(settled).not.toHaveBeenCalled();

    const rejection = expect(request).rejects.toMatchObject({
      status: 0,
      code: 'TIMEOUT',
    });
    await jest.advanceTimersByTimeAsync(50_000);
    await rejection;
    expect(requestSignal!.aborted).toBe(true);
  });
});
