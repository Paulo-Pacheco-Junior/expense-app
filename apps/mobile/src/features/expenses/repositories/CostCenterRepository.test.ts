import { ApiError } from '@/core/api/httpClient';
import { buildCostCenter } from '../testing/fixtures';
import { costCenterRepository } from './CostCenterRepository';

/**
 * Mockamos `globalThis.fetch` para exercitar o `httpClient` de ponta a
 * ponta, incluindo a validação da resposta pelo schema compartilhado.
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

const mockFetch = () => jest.mocked(globalThis.fetch as jest.Mock);

const API_BASE = 'http://localhost:3333/api/v1';

describe('costCenterRepository.list', () => {
  it('chama GET /cost-centers e valida o array com o schema', async () => {
    const costCenters = [
      buildCostCenter(),
      buildCostCenter({
        id: '88888888-8888-4888-8888-888888888888',
        name: 'Operações',
        code: 'OPS',
      }),
    ];
    mockFetch().mockResolvedValue(jsonResponse(costCenters));

    const result = await costCenterRepository.list();

    expect(mockFetch()).toHaveBeenCalledWith(
      `${API_BASE}/cost-centers`,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(result).toEqual(costCenters);
  });

  it('rejeita com ApiError quando a resposta viola o schema', async () => {
    mockFetch().mockResolvedValue(jsonResponse([{ id: 'não é uuid' }]));

    await expect(costCenterRepository.list()).rejects.toBeInstanceOf(ApiError);
  });

  it('propaga o envelope de erro da API', async () => {
    mockFetch().mockResolvedValue(
      jsonResponse({ code: 'UNAUTHORIZED', message: 'Não autenticado' }, 401),
    );

    await expect(costCenterRepository.list()).rejects.toEqual(
      expect.objectContaining({
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Não autenticado',
      }),
    );
  });
});
