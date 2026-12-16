import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth-cookie', () => ({
  readSessionCookie: vi.fn(),
}));

vi.mock('@/lib/api-server', () => ({
  ApiUrlMissingError: class ApiUrlMissingError extends Error {},
  apiFetch: vi.fn(),
}));

import { apiFetch } from '@/lib/api-server';
import { readSessionCookie } from '@/lib/auth-cookie';
import { GET } from './route';

const IDS = {
  org: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  user: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  costCenter: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
  expense: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10',
} as const;

const VALID_PAYLOAD = {
  data: [
    {
      id: IDS.expense,
      organizationId: IDS.org,
      userId: IDS.user,
      costCenterId: IDS.costCenter,
      title: 'Almoço com cliente',
      description: null,
      amountCents: 8550,
      category: 'FOOD',
      status: 'PENDING',
      expenseDate: '2026-12-01T12:00:00.000Z',
      receiptUrl: 'http://localhost:3333/uploads/receipts/recibo.png',
      rejectionReason: null,
      createdAt: '2026-12-01T13:00:00.000Z',
      updatedAt: '2026-12-01T13:00:00.000Z',
      user: {
        id: IDS.user,
        name: 'Ana A',
        email: 'ana@expenseapp.test',
        role: 'EMPLOYEE',
      },
      costCenter: {
        id: IDS.costCenter,
        name: 'Comercial A',
        code: 'CC-A',
        active: true,
      },
    },
  ],
  meta: {
    page: 1,
    limit: 20,
    total: 1,
    totalPages: 1,
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function request(query = ''): Request {
  return new Request(`http://localhost:3000/api/expenses${query}`);
}

describe('GET /api/expenses', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retorna 401 sem cookie de sessão', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue(undefined);

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      code: 'UNAUTHORIZED',
      message: 'Sessão expirada.',
    });
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('retorna 400 com query inválida sem chamar a API', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');

    const response = await GET(request('?status=INVALIDO&page=0'));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Dados inválidos',
    });
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('rejeita busca acima de 160 caracteres sem chamar a API', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');

    const response = await GET(request(`?search=${'a'.repeat(161)}`));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Dados inválidos',
    });
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('repassa 403 da API com código e mensagem sem virar UNAUTHORIZED', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      jsonResponse(
        { code: 'FORBIDDEN', message: 'Apenas gestores podem listar.' },
        403,
      ),
    );

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      code: 'FORBIDDEN',
      message: 'Apenas gestores podem listar.',
      details: null,
    });
  });

  it('converte erro 500 da API em 503', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      jsonResponse({ code: 'INTERNAL_ERROR', message: 'Falha' }, 500),
    );

    const response = await GET(request());

    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({
      code: 'API_UNAVAILABLE',
    });
  });

  it('retorna 502 quando a API devolve payload fora do contrato', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      jsonResponse({ data: [{ id: 'invalido' }], meta: {} }),
    );

    const response = await GET(request());

    expect(response.status).toBe(502);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({
      code: 'INVALID_API_RESPONSE',
    });
  });

  it('retorna 200 com a resposta validada e Cache-Control no-store', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(jsonResponse(VALID_PAYLOAD));

    const response = await GET(
      request(
        '?status=PENDING&costCenterId=' + IDS.costCenter + '&search=foo+bar',
      ),
    );

    expect(apiFetch).toHaveBeenCalledWith(
      `/expenses?page=1&limit=20&status=PENDING&costCenterId=${IDS.costCenter}&search=foo+bar`,
      { token: 'token' },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual(VALID_PAYLOAD);
  });
});
