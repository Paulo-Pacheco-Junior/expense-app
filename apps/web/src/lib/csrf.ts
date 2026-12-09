import 'server-only';

function expectedOrigin(request: Request): string {
  const configured = process.env.APP_ORIGIN?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return new URL(request.url).origin;
}

export function isTrustedPostOrigin(request: Request): boolean {
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site') {
    return false;
  }

  const origin = request.headers.get('origin');
  if (!origin) {
    return (
      fetchSite === null ||
      fetchSite === 'same-origin' ||
      fetchSite === 'same-site' ||
      fetchSite === 'none'
    );
  }

  return origin.replace(/\/+$/, '') === expectedOrigin(request);
}
