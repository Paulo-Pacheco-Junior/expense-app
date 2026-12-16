import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  audit: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa11',
} as const;

const VALID_DETAIL = {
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
  costCenter: {
    id: IDS.costCenter,
    organizationId: IDS.org,
    name: 'Comercial A',
    code: 'CC-A',
    monthlyBudgetCents: 500_000,
    active: true,
    createdAt: '2026-12-01T12:00:00.000Z',
  },
  user: {
    id: IDS.user,
    name: 'Ana A',
    email: 'ana@expenseapp.test',
    role: 'EMPLOYEE',
  },
  auditLogs: [
    {
      id: IDS.audit,
      organizationId: IDS.org,
      expenseId: IDS.expense,
      actorId: IDS.user,
      action: 'CREATED',
      fromStatus: null,
      toStatus: 'PENDING',
      note: null,
      createdAt: '2026-12-01T13:00:00.000Z',
      actor: {
        id: IDS.user,
        name: 'Ana A',
        email: 'ana@expenseapp.test',
        role: 'EMPLOYEE',
      },
    },
  ],
};

function context(id: string = IDS.expense) {
  return { params: Promise.resolve({ id }) };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('GET /api/expenses/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retorna 401 sem cookie de sessão', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue(undefined);

    const response = await GET(new Request('http://localhost'), context());

    expect(response.status).toBe(401);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('retorna 400 para id inválido sem chamar a API', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');

    const response = await GET(
      new Request('http://localhost'),
      context('invalido'),
    );

    expect(response.status).toBe(400);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('carrega e valida o detalhe autenticado da despesa', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(jsonResponse(VALID_DETAIL));

    const response = await GET(new Request('http://localhost'), context());

    expect(apiFetch).toHaveBeenCalledWith(`/expenses/${IDS.expense}`, {
      token: 'token',
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual(VALID_DETAIL);
  });

  it('propaga 404 da API com o contrato de erro', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      jsonResponse(
        { code: 'NOT_FOUND', message: 'Recurso não encontrado' },
        404,
      ),
    );

    const response = await GET(new Request('http://localhost'), context());

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      code: 'NOT_FOUND',
      message: 'Recurso não encontrado',
      details: null,
    });
  });
});
