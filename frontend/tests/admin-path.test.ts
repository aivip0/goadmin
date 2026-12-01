import { expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

it('serves login only under the configured prefix and hides legacy entry paths', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    code: 0,
    message: 'success',
    data: { admin_path: '/control-panel' },
  }), { headers: { 'Content-Type': 'application/json' } })));
  const { default: proxy } = await import('@/proxy');

  const rewritten = await proxy(new NextRequest('http://frontend/control-panel/settings?tab=general'));
  expect(rewritten.headers.get('x-middleware-rewrite')).toBe('http://frontend/admin/settings?tab=general');

  const login = await proxy(new NextRequest('http://frontend/control-panel/login?reason=password-changed'));
  expect(login.headers.get('x-middleware-rewrite')).toBe('http://frontend/login?reason=password-changed');

  const legacy = await proxy(new NextRequest('http://frontend/admin/users'));
  expect(legacy.status).toBe(404);
  expect(legacy.headers.get('location')).toBeNull();

  const publicLogin = await proxy(new NextRequest('http://frontend/login'));
  expect(publicLogin.status).toBe(404);
  expect(publicLogin.headers.get('location')).toBeNull();

  const legacyLogin = await proxy(new NextRequest('http://frontend/admin/login'));
  expect(legacyLogin.status).toBe(404);
  expect(legacyLogin.headers.get('location')).toBeNull();

  const spoofed = await proxy(new NextRequest('http://frontend/login', {
    headers: { 'x-goadmin-internal-rewrite': 'not-the-runtime-token' },
  }));
  expect(spoofed.status).toBe(404);
});
