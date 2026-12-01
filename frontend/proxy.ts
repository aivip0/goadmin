import { NextResponse, type NextRequest } from 'next/server';

const adminPathPattern = /^(?:\/[a-z0-9-]+)+$/;
const internalRewriteHeader = 'x-goadmin-internal-rewrite';
const internalRewriteToken = crypto.randomUUID();
let cachedPath = '/admin';
let cachedAt = 0;

async function adminPath(): Promise<string> {
  if (Date.now() - cachedAt < 5_000) return cachedPath;
  try {
    const base = new URL(process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:8080');
    const response = await fetch(new URL('/api/v1/public/config', base), {
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    const body = await response.json() as { data?: { admin_path?: unknown } };
    const path = body.data?.admin_path;
    cachedPath = typeof path === 'string' && adminPathPattern.test(path) && path !== '/api' && !path.startsWith('/api/') && path !== '/login' && path !== '/health' ? path : '/admin';
    cachedAt = Date.now();
  } catch {
    cachedPath = '/admin';
    cachedAt = Date.now();
  }
  return cachedPath;
}

export default async function proxy(request: NextRequest) {
  const configured = await adminPath();
  const pathname = request.nextUrl.pathname;
  const internalRewrite = request.headers.get(internalRewriteHeader) === internalRewriteToken;

  if (configured !== '/admin' && !internalRewrite && (pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/login')) {
    return new NextResponse(null, {
      status: 404,
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  }
  if (pathname === `${configured}/login`) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    const headers = new Headers(request.headers);
    headers.set(internalRewriteHeader, internalRewriteToken);
    return NextResponse.rewrite(url, { request: { headers } });
  }
  if (configured !== '/admin' && (pathname === configured || pathname.startsWith(`${configured}/`))) {
    const url = request.nextUrl.clone();
    url.pathname = '/admin' + pathname.slice(configured.length);
    const headers = new Headers(request.headers);
    headers.set(internalRewriteHeader, internalRewriteToken);
    return NextResponse.rewrite(url, { request: { headers } });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|health).*)'],
};
