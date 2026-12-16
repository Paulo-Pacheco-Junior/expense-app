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

const COST_CENTER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';

function request(query = ''): Request {
  return new Request(`http://localhost:3000/api/expenses/export${query}`);
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('GET /api/expenses/export', () => {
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
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('retorna 400 para filtros inválidos sem chamar a API', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');

    const response = await GET(request(`?search=${'a'.repeat(161)}`));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('repassa 403 da API sem trocar o código por UNAUTHORIZED', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      jsonResponse({ code: 'FORBIDDEN', message: 'Apenas gestores.' }, 403),
    );

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      code: 'FORBIDDEN',
      message: 'Apenas gestores.',
      details: null,
    });
  });

  it('retorna 502 quando a API responde 200 sem CSV', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      new Response('<html>nao eh csv</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }),
    );

    const response = await GET(request());

    expect(response.status).toBe(502);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      code: 'INVALID_API_RESPONSE',
      message: 'A API retornou um arquivo inválido.',
      details: null,
    });
    expect(response.headers.get('content-disposition')).toBeNull();
  });

  it('exporta CSV com os filtros atuais e cabeçalhos de download', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      new Response('\uFEFFtitulo;valor\r\nAlmoço;8550\r\n', {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="despesas.csv"',
        },
      }),
    );

    const response = await GET(
      request(`?status=PENDING&costCenterId=${COST_CENTER_ID}&search=foo+bar`),
    );

    expect(apiFetch).toHaveBeenCalledWith(
      `/expenses/export?status=PENDING&costCenterId=${COST_CENTER_ID}&search=foo+bar`,
      { token: 'token' },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toBe(
      'text/csv; charset=utf-8',
    );
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="despesas.csv"',
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes.slice(3))).toBe(
      'titulo;valor\r\nAlmoço;8550\r\n',
    );
  });
});
