import { expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

it('rewrites the configured admin prefix and keeps the legacy path as a redirect', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    code: 0,
    message: 'success',
    data: { admin_path: '/control-panel' },
  }), { headers: { 'Content-Type': 'application/json' } })));
  const { default: proxy } = await import('@/proxy');

  const rewritten = await proxy(new NextRequest('http://frontend/control-panel/settings?tab=general'));
  expect(rewritten.headers.get('x-middleware-rewrite')).toBe('http://frontend/admin/settings?tab=general');

  const legacy = await proxy(new NextRequest('http://frontend/admin/users'));
  expect(legacy.status).toBe(308);
  expect(legacy.headers.get('location')).toBe('http://frontend/control-panel/users');

  const login = await proxy(new NextRequest('http://frontend/login'));
  expect(login.headers.get('x-middleware-rewrite')).toBeNull();
  expect(login.headers.get('location')).toBeNull();
});
