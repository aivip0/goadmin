'use client';

import { usePathname } from 'next/navigation';

const adminRouteSuffixes = [
  '/audit-logs',
  '/login-logs',
  '/notifications',
  '/permissions',
  '/api-keys',
  '/articles',
  '/profile',
  '/settings',
  '/plugins',
  '/media',
  '/users',
  '/roles',
  '/menus',
  '/jobs',
].sort((left, right) => right.length - left.length);

const validPrefix = /^(?:\/[a-z0-9-]+)+$/;

export function resolveAdminBase(pathname?: string): string {
  if (!pathname || !pathname.startsWith('/')) return '/admin';
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return '/admin';
  if (pathname === '/login') return '/admin';
  if (pathname.endsWith('/login')) return pathname.slice(0, -'/login'.length) || '/admin';
  for (const suffix of adminRouteSuffixes) {
    const marker = `${suffix}/`;
    const index = pathname.endsWith(suffix) ? pathname.length - suffix.length : pathname.lastIndexOf(marker);
    if (index <= 0) continue;
    const base = pathname.slice(0, index);
    if (validPrefix.test(base)) return base;
  }
  return validPrefix.test(pathname) ? pathname : '/admin';
}

export function adminHref(internalPath: string, basePath?: string): string {
  const base = resolveAdminBase(basePath);
  if (internalPath === '/admin') return base;
  if (internalPath.startsWith('/admin/')) return base + internalPath.slice('/admin'.length);
  return internalPath;
}

export function adminLoginHref(basePath?: string): string {
  return `${resolveAdminBase(basePath)}/login`;
}

export function normalizeAdminPath(pathname: string, basePath?: string): string {
  const base = resolveAdminBase(basePath ?? pathname);
  if (pathname === base) return '/admin';
  if (pathname.startsWith(`${base}/`)) return '/admin' + pathname.slice(base.length);
  return pathname;
}

export function useAdminBasePath(): string {
  return resolveAdminBase(usePathname());
}
