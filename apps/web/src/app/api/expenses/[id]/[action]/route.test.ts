import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/auth-cookie', () => ({
  readSessionCookie: vi.fn(),
}));

vi.mock('@/lib/api-server', () => ({
  ApiUrlMissingError: class ApiUrlMissingError extends Error {},
  apiFetch: vi.fn(),
}));

import { apiFetch } from '@/lib/api-server';
import { readSessionCookie } from '@/lib/auth-cookie';
import { PATCH } from './route';

const IDS = {
  org: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  user: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  costCenter: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
  expense: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10',
} as const;

const EXPENSE = {
  id: IDS.expense,
  organizationId: IDS.org,
  userId: IDS.user,
  costCenterId: IDS.costCenter,
  title: 'Almoço com cliente',
  description: null,
  amountCents: 8550,
  category: 'FOOD',
  status: 'APPROVED',
  expenseDate: '2026-12-01T12:00:00.000Z',
  receiptUrl: 'http://localhost:3333/uploads/receipts/recibo.png',
  rejectionReason: null,
  createdAt: '2026-12-01T13:00:00.000Z',
  updatedAt: '2026-12-01T14:00:00.000Z',
};

function context(action: string) {
  return { params: Promise.resolve({ id: IDS.expense, action }) };
}

function request(body?: unknown): Request {
  return new Request('http://localhost/api/expenses/action', {
    method: 'PATCH',
    headers:
      body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('PATCH /api/expenses/[id]/[action]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retorna 401 sem cookie de sessão', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue(undefined);

    const response = await PATCH(request(), context('approve'));

    expect(response.status).toBe(401);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('rejeita origem cross-site antes de ler a sessão', async () => {
    const crossSiteRequest = new Request(
      'http://localhost/api/expenses/action',
      {
        method: 'PATCH',
        headers: { 'sec-fetch-site': 'cross-site' },
      },
    );

    const response = await PATCH(crossSiteRequest, context('approve'));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'CSRF_REJECTED' });
    expect(readSessionCookie).not.toHaveBeenCalled();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it.each(['approve', 'pay'])('encaminha %s autenticado', async (action) => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(jsonResponse(EXPENSE));

    const response = await PATCH(request(), context(action));

    expect(apiFetch).toHaveBeenCalledWith(
      `/expenses/${IDS.expense}/${action}`,
      {
        token: 'token',
        method: 'PATCH',
        body: undefined,
      },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(EXPENSE);
  });

  it('valida e encaminha o motivo da rejeição', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(jsonResponse(EXPENSE));

    const response = await PATCH(
      request({ reason: 'Fora da política' }),
      context('reject'),
    );

    expect(apiFetch).toHaveBeenCalledWith(`/expenses/${IDS.expense}/reject`, {
      token: 'token',
      method: 'PATCH',
      body: JSON.stringify({ reason: 'Fora da política' }),
    });
    expect(response.status).toBe(200);
  });

  it.each(['', 'abc'])(
    'recusa motivo inválido sem chamar a API',
    async (reason) => {
      vi.mocked(readSessionCookie).mockResolvedValue('token');

      const response = await PATCH(request({ reason }), context('reject'));

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(apiFetch).not.toHaveBeenCalled();
    },
  );

  it('propaga transição inválida sem converter o erro', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      jsonResponse(
        {
          code: 'INVALID_STATUS_TRANSITION',
          message: 'Transição de status inválida',
        },
        409,
      ),
    );

    const response = await PATCH(request(), context('pay'));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      code: 'INVALID_STATUS_TRANSITION',
      message: 'Transição de status inválida',
      details: null,
    });
  });
});
