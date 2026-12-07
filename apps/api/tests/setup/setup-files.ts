import 'reflect-metadata';
import { assertTestDatabase } from './test-env.js';

assertTestDatabase();

const originalFetch = globalThis.fetch.bind(globalThis);

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.includes('exp.host')) {
    return new Response(JSON.stringify({ data: [{ status: 'ok' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return originalFetch(input, init);
}) as typeof fetch;
