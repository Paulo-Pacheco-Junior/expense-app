const DEFAULT_API_URL = 'http://localhost:3333';

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
const apiOrigin = (configuredApiUrl || DEFAULT_API_URL).replace(/\/+$/, '');

export const env = {
  apiUrl: `${apiOrigin}/api/v1`,
  requestTimeoutMs: 10_000,
  demoEnabled: process.env.EXPO_PUBLIC_DEMO === 'true',
} as const;
