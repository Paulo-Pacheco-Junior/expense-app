import { ApiError } from './httpClient';
import { shouldRetryApiQuery } from './queryRetry';

describe('shouldRetryApiQuery', () => {
  it.each([400, 401, 403, 404, 409])(
    'não repete erros de cliente com status %d',
    (status) => {
      const error = new ApiError(status, 'API_ERROR', 'Mensagem da API');

      expect(shouldRetryApiQuery(0, error)).toBe(false);
    },
  );

  it('tenta uma única vez erros de servidor 5xx', () => {
    const error = new ApiError(500, 'INTERNAL_ERROR', 'Falha interna');

    expect(shouldRetryApiQuery(0, error)).toBe(true);
    expect(shouldRetryApiQuery(1, error)).toBe(false);
  });

  it('tenta uma única vez falhas de rede/timeout (status 0)', () => {
    const error = new ApiError(0, 'NETWORK_ERROR', 'Falha de conexão');

    expect(shouldRetryApiQuery(0, error)).toBe(true);
    expect(shouldRetryApiQuery(1, error)).toBe(false);
  });

  it('tenta uma única vez erros desconhecidos', () => {
    expect(shouldRetryApiQuery(0, new Error('boom'))).toBe(true);
    expect(shouldRetryApiQuery(1, new Error('boom'))).toBe(false);
  });
});
