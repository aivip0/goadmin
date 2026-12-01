import { expect, it } from 'vitest';
import { adminHref, adminLoginHref, normalizeAdminPath, resolveAdminBase } from '@/lib/admin-path';

it('derives the configured base for roots, nested pages and login', () => {
  expect(resolveAdminBase('/control-panel')).toBe('/control-panel');
  expect(resolveAdminBase('/control-panel/settings')).toBe('/control-panel');
  expect(resolveAdminBase('/control-panel/articles/019abc')).toBe('/control-panel');
  expect(resolveAdminBase('/control-panel/console/login')).toBe('/control-panel/console');
  expect(resolveAdminBase('/admin/users')).toBe('/admin');
  expect(resolveAdminBase('/login')).toBe('/admin');
});

it('converts internal admin routes without retaining the legacy prefix', () => {
  expect(adminHref('/admin', '/control-panel')).toBe('/control-panel');
  expect(adminHref('/admin/profile', '/control-panel')).toBe('/control-panel/profile');
  expect(adminHref('/admin/articles/019abc', '/control-panel')).toBe('/control-panel/articles/019abc');
  expect(adminLoginHref('/control-panel/profile')).toBe('/control-panel/login');
  expect(normalizeAdminPath('/control-panel/profile', '/control-panel')).toBe('/admin/profile');
});
