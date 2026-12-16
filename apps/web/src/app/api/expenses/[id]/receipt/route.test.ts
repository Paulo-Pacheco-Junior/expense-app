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

const EXPENSE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10';

function context(id: string = EXPENSE_ID) {
  return { params: Promise.resolve({ id }) };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function imageResponse(bytes: Uint8Array, contentType: string): Response {
  return new Response(bytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

describe('GET /api/expenses/[id]/receipt', () => {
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

  it('busca o comprovante pela despesa na API e preserva os bytes', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    vi.mocked(apiFetch).mockResolvedValue(imageResponse(bytes, 'image/png'));

    const response = await GET(new Request('http://localhost'), context());

    expect(apiFetch).toHaveBeenCalledWith(`/expenses/${EXPENSE_ID}/receipt`, {
      token: 'token',
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it('propaga 404 de despesa de outra organização', async () => {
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

  it('retorna 401 quando a API rejeita o token', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      jsonResponse({ code: 'UNAUTHORIZED', message: 'Não autenticado' }, 401),
    );

    const response = await GET(new Request('http://localhost'), context());

    expect(response.status).toBe(401);
  });

  it('converte 5xx da API em 503 API_UNAVAILABLE', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      new Response('<html>erro interno</html>', {
        status: 500,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    const response = await GET(new Request('http://localhost'), context());

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      code: 'API_UNAVAILABLE',
      message: 'API indisponível.',
      details: null,
    });
  });

  it('trata erro upstream sem JSON válido no status adequado sem vazar o corpo', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      new Response('<html>stack trace secreto</html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    const response = await GET(new Request('http://localhost'), context());
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toEqual({
      code: 'NOT_FOUND',
      message: 'Não foi possível carregar o comprovante.',
      details: null,
    });
    expect(JSON.stringify(body)).not.toContain('stack trace');
  });

  it('rejeita resposta que não seja uma imagem suportada', async () => {
    vi.mocked(readSessionCookie).mockResolvedValue('token');
    vi.mocked(apiFetch).mockResolvedValue(
      new Response('<html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    const response = await GET(new Request('http://localhost'), context());

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      code: 'INVALID_API_RESPONSE',
    });
  });
});
