import { NextResponse, type NextRequest } from 'next/server';

// Private, single-user site: one password protects every page and API route.
export function proxy(request: NextRequest) {
  // TradingView cannot log in. The webhook POST checks MT5_WEBHOOK_SECRET itself.
  if (
    request.nextUrl.pathname === '/api/webhooks/mt5' &&
    request.method === 'POST' &&
    process.env.MT5_WEBHOOK_SECRET?.trim()
  ) {
    return NextResponse.next();
  }

  const password = process.env.APP_PASSWORD;
  if (!password) {
    if (process.env.NODE_ENV !== 'production') return NextResponse.next();
    return new NextResponse('Set APP_PASSWORD in Vercel, then redeploy.', { status: 503 });
  }

  const header = request.headers.get('authorization') ?? '';
  if (header.startsWith('Basic ')) {
    try {
      const decoded = atob(header.slice(6));
      // Any username is accepted; only the password is checked.
      if (decoded.slice(decoded.indexOf(':') + 1) === password) return NextResponse.next();
    } catch {
      // Malformed header: fall through to the login prompt.
    }
  }

  return new NextResponse('Password required.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="APEX Terminal"' },
  });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|manifest.webmanifest|.*\\.(?:png|svg|ico)$).*)'],
};
