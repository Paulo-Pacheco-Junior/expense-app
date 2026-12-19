import { ApiError } from '@/core/api/httpClient';
import { buildExpenseDetail, buildExpenseListItem } from '../testing/fixtures';
import { expenseRepository } from './ExpenseRepository';

/**
 * Mockamos `globalThis.fetch` (e não o `apiRequest`) para exercitar o
 * `httpClient` de ponta a ponta, incluindo a validação das respostas
 * pelos schemas compartilhados.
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

describe('expenseRepository.list', () => {
  it('chama GET /expenses com page, limit e status', async () => {
    const listItem = buildExpenseListItem();
    mockFetch().mockResolvedValue(
      jsonResponse({
        data: [listItem],
        meta: { page: 2, limit: 20, total: 30, totalPages: 2 },
      }),
    );

    const result = await expenseRepository.list({
      page: 2,
      limit: 20,
      status: 'REJECTED',
    });

    expect(mockFetch()).toHaveBeenCalledWith(
      `${API_BASE}/expenses?page=2&limit=20&status=REJECTED`,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(result.data).toEqual([listItem]);
    expect(result.meta).toEqual({
      page: 2,
      limit: 20,
      total: 30,
      totalPages: 2,
    });
  });

  it('omite o parâmetro status quando ele não é informado', async () => {
    mockFetch().mockResolvedValue(
      jsonResponse({
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      }),
    );

    await expenseRepository.list({ page: 1, limit: 20 });

    expect(mockFetch()).toHaveBeenCalledWith(
      `${API_BASE}/expenses?page=1&limit=20`,
      expect.anything(),
    );
  });

  it('codifica os valores da query string', async () => {
    mockFetch().mockResolvedValue(
      jsonResponse({
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      }),
    );

    await expenseRepository.list({
      page: 1,
      limit: 20,
      search: 'jantar & café',
    });

    expect(mockFetch()).toHaveBeenCalledWith(
      `${API_BASE}/expenses?page=1&limit=20&search=${encodeURIComponent('jantar & café')}`,
      expect.anything(),
    );
  });

  it('rejeita com ApiError quando a resposta viola o schema compartilhado', async () => {
    mockFetch().mockResolvedValue(jsonResponse({ data: [], meta: {} }));

    await expect(
      expenseRepository.list({ page: 1, limit: 20 }),
    ).rejects.toBeInstanceOf(ApiError);
  });
});

describe('expenseRepository.findById', () => {
  it('chama GET /expenses/:id e valida o detalhe com o schema', async () => {
    const detail = buildExpenseDetail();
    mockFetch().mockResolvedValue(jsonResponse(detail));

    const result = await expenseRepository.findById(detail.id);

    expect(mockFetch()).toHaveBeenCalledWith(
      `${API_BASE}/expenses/${detail.id}`,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(result).toEqual(detail);
  });

  it('codifica o id no path', async () => {
    mockFetch().mockResolvedValue(jsonResponse(buildExpenseDetail()));

    await expenseRepository.findById('id com espaço');

    expect(mockFetch()).toHaveBeenCalledWith(
      `${API_BASE}/expenses/${encodeURIComponent('id com espaço')}`,
      expect.anything(),
    );
  });

  it('rejeita com ApiError quando o detalhe viola o schema', async () => {
    mockFetch().mockResolvedValue(jsonResponse({ id: 'não é uuid' }));

    await expect(
      expenseRepository.findById('11111111-1111-4111-8111-111111111111'),
    ).rejects.toBeInstanceOf(ApiError);
  });
});
