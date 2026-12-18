import { loginResponseSchema } from '@expenseapp/shared';
import { apiRequest, registerHttpClientCallbacks } from './httpClient';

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
});
