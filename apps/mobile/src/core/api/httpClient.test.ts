import { loginResponseSchema } from '@expenseapp/shared';
import { z } from 'zod';
import { apiRequest, registerHttpClientCallbacks } from './httpClient';

const RECEIPT_URL = 'http://localhost:3333/uploads/receipts/comprovante.jpg';

const uploadOkSchema = z.object({ receiptUrl: z.string() });

function mockResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(body),
  } as unknown as Response;
}

const errorEnvelope = {
  code: 'UNAUTHORIZED',
  message: 'Não autenticado',
};

type FetchCall = [
  string,
  { method?: string; headers: Record<string, string>; body?: unknown },
];

const callAt = (
  fetchSpy: { mock: { calls: ReadonlyArray<readonly unknown[]> } },
  index = 0,
): FetchCall => fetchSpy.mock.calls[index] as unknown as FetchCall;

describe('httpClient', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('converte o envelope de erro em ApiError', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      mockResponse(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dados inválidos',
        details: { field: 'email' },
      }),
    );

    const request = apiRequest('/auth/login', loginResponseSchema, {
      method: 'POST',
      body: {},
    });

    await expect(request).rejects.toEqual(
      expect.objectContaining({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'Dados inválidos',
        details: { field: 'email' },
      }),
    );
  });

  it('não chama onUnauthorized em um 401 sem Bearer', async () => {
    const onUnauthorized = jest.fn<void, [string]>();
    registerHttpClientCallbacks({
      getAccessToken: () => null,
      onUnauthorized,
    });
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(mockResponse(401, errorEnvelope));

    await expect(
      apiRequest('/auth/login', loginResponseSchema, { method: 'POST' }),
    ).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('chama onUnauthorized com o token da request em um 401 com Bearer', async () => {
    const onUnauthorized = jest.fn<void, [string]>();
    registerHttpClientCallbacks({
      getAccessToken: () => 'token-antigo',
      onUnauthorized,
    });
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(mockResponse(401, errorEnvelope));

    await expect(apiRequest('/auth/me', loginResponseSchema)).rejects.toThrow(
      'Não autenticado',
    );
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledWith('token-antigo');
    expect(fetchSpy).toHaveBeenCalledWith(
      'http://localhost:3333/api/v1/auth/me',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer token-antigo',
        }),
      }),
    );
  });

  it('converte abort do próprio timeout em TIMEOUT', async () => {
    jest.useFakeTimers();
    jest.spyOn(globalThis, 'fetch').mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    const request = apiRequest('/auth/me', loginResponseSchema);
    const rejection = expect(request).rejects.toMatchObject({
      status: 0,
      code: 'TIMEOUT',
      message: 'A operação demorou demais. Tente novamente.',
    });
    await jest.advanceTimersByTimeAsync(10_000);

    await rejection;
  });

  it('mantém o timeout ativo até response.json terminar', async () => {
    jest.useFakeTimers();
    let requestSignal: AbortSignal | null = null;
    jest.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      requestSignal = init?.signal ?? null;
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          new Promise((_resolve, reject) => {
            requestSignal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'));
            });
          }),
      } as Response);
    });

    const request = apiRequest('/auth/me', loginResponseSchema);
    const rejection = expect(request).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: 'A operação demorou demais. Tente novamente.',
    });
    await jest.advanceTimersByTimeAsync(10_000);

    await rejection;
  });

  it('converte JSON inválido em uma resposta 200 em INVALID_RESPONSE', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockRejectedValue(new SyntaxError('JSON inválido')),
    } as unknown as Response);

    await expect(
      apiRequest('/auth/me', loginResponseSchema),
    ).rejects.toMatchObject({
      status: 200,
      code: 'INVALID_RESPONSE',
      message: 'A API retornou uma resposta inválida.',
    });
  });

  it('converte falha de rede em NETWORK_ERROR com mensagem local', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));

    await expect(apiRequest('/auth/me', loginResponseSchema)).rejects.toEqual(
      expect.objectContaining({
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Falha de conexão. Verifique sua internet e tente novamente.',
      }),
    );
  });

  it('envia FormData como instância direta, sem Content-Type', async () => {
    registerHttpClientCallbacks({
      getAccessToken: () => 'token-multipart',
      onUnauthorized: jest.fn(),
    });
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(mockResponse(200, { receiptUrl: RECEIPT_URL }));
    const formData = new FormData();
    formData.append('file', 'conteudo');

    await apiRequest('/uploads/receipt', uploadOkSchema, {
      method: 'POST',
      body: formData,
    });

    const [url, init] = callAt(fetchSpy);
    expect(url).toBe('http://localhost:3333/api/v1/uploads/receipt');
    expect(init.body).toBe(formData);
    expect(init.headers).toEqual({
      Authorization: 'Bearer token-multipart',
    });
    expect(init.headers['Content-Type']).toBeUndefined();
  });

  it('descarta Content-Type customizado quando o corpo é FormData', async () => {
    registerHttpClientCallbacks({
      getAccessToken: () => 'token-multipart',
      onUnauthorized: jest.fn(),
    });
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(mockResponse(200, { receiptUrl: RECEIPT_URL }));
    const formData = new FormData();
    formData.append('file', 'conteudo');

    await apiRequest('/uploads/receipt', uploadOkSchema, {
      method: 'POST',
      body: formData,
      headers: {
        'Content-Type': 'multipart/form-data; boundary=x',
        'Idempotency-Key': 'chave-1',
      },
    });

    const [, init] = callAt(fetchSpy);
    expect(init.headers).toEqual({
      'Idempotency-Key': 'chave-1',
      Authorization: 'Bearer token-multipart',
    });
    expect(init.headers['Content-Type']).toBeUndefined();
  });

  it('mescla headers customizados sem sobrescrever Authorization', async () => {
    registerHttpClientCallbacks({
      getAccessToken: () => 'token-sessao',
      onUnauthorized: jest.fn(),
    });
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(mockResponse(200, { receiptUrl: RECEIPT_URL }));

    await apiRequest('/expenses', uploadOkSchema, {
      method: 'POST',
      body: { title: 'x' },
      headers: {
        'Idempotency-Key': 'chave-1',
        Authorization: 'Bearer invasor',
      },
    });

    const [, init] = callAt(fetchSpy);
    expect(init.headers).toEqual({
      'Idempotency-Key': 'chave-1',
      'Content-Type': 'application/json',
      Authorization: 'Bearer token-sessao',
    });
  });

  it('mantém Content-Type JSON para corpos que não são FormData', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(mockResponse(200, { receiptUrl: RECEIPT_URL }));

    await apiRequest('/expenses', uploadOkSchema, {
      method: 'POST',
      body: { title: 'x' },
    });

    const [, init] = callAt(fetchSpy);
    expect(init.body).toBe(JSON.stringify({ title: 'x' }));
    expect(init.headers['Content-Type']).toBe('application/json');
  });

  it('chama onUnauthorized em 401 com corpo multipart', async () => {
    const onUnauthorized = jest.fn<void, [string]>();
    registerHttpClientCallbacks({
      getAccessToken: () => 'token-expirado',
      onUnauthorized,
    });
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(mockResponse(401, errorEnvelope));
    const formData = new FormData();

    await expect(
      apiRequest('/uploads/receipt', uploadOkSchema, {
        method: 'POST',
        body: formData,
      }),
    ).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledWith('token-expirado');
  });

  it('converte envelope 413 de upload em ApiError', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      mockResponse(413, {
        code: 'FILE_TOO_LARGE',
        message: 'O comprovante deve ter no máximo 5 MB',
      }),
    );

    await expect(
      apiRequest('/uploads/receipt', loginResponseSchema, {
        method: 'POST',
        body: new FormData(),
      }),
    ).rejects.toEqual(
      expect.objectContaining({
        status: 413,
        code: 'FILE_TOO_LARGE',
      }),
    );
  });

  it('mantém o timeout cobrindo corpos multipart', async () => {
    jest.useFakeTimers();
    jest.spyOn(globalThis, 'fetch').mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    const request = apiRequest('/uploads/receipt', uploadOkSchema, {
      method: 'POST',
      body: new FormData(),
    });
    const rejection = expect(request).rejects.toMatchObject({
      status: 0,
      code: 'TIMEOUT',
    });
    await jest.advanceTimersByTimeAsync(10_000);

    await rejection;
  });

  it('respeita timeoutMs próprio no multipart: não aborta aos 10 s e aborta no timeout configurado', async () => {
    jest.useFakeTimers();
    let requestSignal: AbortSignal | null = null;
    jest.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      requestSignal = init?.signal ?? null;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    const settled = jest.fn();
    const request = apiRequest('/uploads/receipt', uploadOkSchema, {
      method: 'POST',
      body: new FormData(),
      timeoutMs: 60_000,
    });
    void request.then(
      () => settled('resolved'),
      () => settled('rejected'),
    );

    await jest.advanceTimersByTimeAsync(10_000);
    expect(requestSignal).not.toBeNull();
    expect(requestSignal!.aborted).toBe(false);
    expect(settled).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(49_999);
    expect(requestSignal!.aborted).toBe(false);
    expect(settled).not.toHaveBeenCalled();

    const rejection = expect(request).rejects.toMatchObject({
      status: 0,
      code: 'TIMEOUT',
    });
    await jest.advanceTimersByTimeAsync(1);
    await rejection;
    expect(requestSignal!.aborted).toBe(true);
  });
});
