import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth-cookie';
import { isTrustedPostOrigin } from '@/lib/csrf';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export async function POST(request: Request) {
  if (!isTrustedPostOrigin(request)) {
    console.error('[auth] logout status=403 code=CSRF_REJECTED');
    return NextResponse.json(
      {
        code: 'CSRF_REJECTED',
        message: 'Origem da requisição não permitida.',
        details: null,
      },
      { status: 403, headers: NO_STORE },
    );
  }

  await clearSessionCookie();
  return new NextResponse(null, { status: 204, headers: NO_STORE });
}
