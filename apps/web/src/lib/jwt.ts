import 'server-only';

export function readTokenExpiry(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const payload = parts[1];
  if (!payload) {
    return null;
  }

  try {
    const json = Buffer.from(payload, 'base64url').toString('utf8');
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null || !('exp' in parsed)) {
      return null;
    }
    const exp = parsed.exp;
    if (typeof exp !== 'number' || !Number.isFinite(exp)) {
      return null;
    }
    return exp;
  } catch {
    return null;
  }
}
