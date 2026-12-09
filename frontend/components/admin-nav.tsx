'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Activity, Bell, ChevronDown, ExternalLink, FileText, Folder, Images, KeyRound, LayoutDashboard,
  ListTree, LogIn, Puzzle, ScrollText, Settings, Shield, Users, type LucideIcon,
} from 'lucide-react';
import type { MenuNode } from '@/services/admin';
import { useLocale } from '@/components/locale-provider';
import { adminHref, normalizeAdminPath, useAdminBasePath } from '@/lib/admin-path';

const icons: Record<string, LucideIcon> = {
  LayoutDashboard, Users, Shield, KeyRound, ListTree, ExternalLink, Folder, FileText, Settings, Images,
  ScrollText, LogIn, Bell, Puzzle,
};

const groups = [
  { id: 'workspace', label: '工作台', keys: ['dashboard'] },
  { id: 'access', label: '权限与组织', keys: ['users', 'roles', 'permissions', 'menus'] },
  { id: 'content', label: '内容与资源', keys: ['media', 'articles', 'article_categories'] },
  { id: 'operations', label: '运营与安全', keys: ['notifications', 'audit_logs', 'login_logs'] },
  { id: 'developer', label: '开发与自动化', keys: ['api_keys', 'jobs', 'plugins'] },
  { id: 'system', label: '系统', keys: ['settings'] },
] as const;

function menuGroup(menu: MenuNode): string {
  const key = menu.component_key || menu.children?.find(child => child.component_key)?.component_key || '';
  return groups.find(group => (group.keys as readonly string[]).includes(key))?.id ?? 'extensions';
}

function isActivePath(pathname: string, path: string | null): boolean {
  return !!path && (pathname === path || (path !== '/admin' && pathname.startsWith(`${path}/`)));
}

export function AdminNav({ menus, onNavigate }: { menus: MenuNode[]; onNavigate?: () => void }) {
  const basePath = useAdminBasePath();
  const pathname = normalizeAdminPath(usePathname(), basePath);
  const { t } = useLocale();
  const grouped = useMemo(() => {
    const sections = new Map<string, MenuNode[]>();
    for (const menu of menus) {
      const key = menuGroup(menu);
      sections.set(key, [...(sections.get(key) ?? []), menu]);
    }
    return [
      ...groups.map(group => ({ ...group, items: sections.get(group.id) ?? [] })),
      { id: 'extensions', label: '扩展模块', keys: [], items: sections.get('extensions') ?? [] },
    ].filter(section => section.items.length > 0);
  }, [menus]);

  return <nav aria-label={t('管理导航')} className="admin-nav-groups">
    {grouped.map(section => <section key={section.id} className="admin-nav-group" aria-labelledby={`${section.id}-nav-label`}>
      <p id={`${section.id}-nav-label`} className="admin-nav-group-label">{t(section.label)}</p>
      <div className="admin-nav-group-items">
        {section.items.map(menu => <NavNode key={menu.id} menu={menu} pathname={pathname} basePath={basePath} depth={0} onNavigate={onNavigate} />)}
      </div>
    </section>)}
  </nav>;
}

function NavNode({ menu, pathname, basePath, depth, onNavigate }: {
  menu: MenuNode;
  pathname: string;
  basePath: string;
  depth: number;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(true);
  const { t } = useLocale();
  const Icon = icons[menu.icon ?? ''] ?? Activity;
  const active = isActivePath(pathname, menu.path ?? null);
  const children = menu.children ?? [];

  if (menu.menu_type === 'directory') {
    return <section className="admin-nav-branch">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
        className="admin-nav admin-nav-directory w-full text-left"
        style={{ paddingLeft: 10 + depth * 12 }}
      >
        <NavIcon Icon={Icon} />
        <span className="admin-nav-label">{t(menu.name)}</span>
        <ChevronDown size={15} className={`admin-nav-chevron ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
      </button>
      {open && children.length > 0 && <div className="admin-nav-children">
        {children.map(child => <NavNode key={child.id} menu={child} pathname={pathname} basePath={basePath} depth={depth + 1} onNavigate={onNavigate} />)}
      </div>}
    </section>;
  }

  const style = { paddingLeft: 10 + depth * 12 };
  if (menu.is_external) {
    return <a className="admin-nav" style={style} href={menu.path ?? '#'} target="_blank" rel="noopener noreferrer" onClick={onNavigate}>
      <NavIcon Icon={Icon} />
      <span className="admin-nav-label">{t(menu.name)}</span>
      <ExternalLink className="ml-auto shrink-0" size={13} aria-hidden="true" />
    </a>;
  }
  return <Link
    className="admin-nav"
    style={style}
    href={adminHref(menu.path ?? '/admin', basePath)}
    aria-current={active ? 'page' : undefined}
    onClick={onNavigate}
  >
    <NavIcon Icon={Icon} active={active} />
    <span className="admin-nav-label">{t(menu.name)}</span>
  </Link>;
}

function NavIcon({ Icon, active = false }: { Icon: LucideIcon; active?: boolean }) {
  return <span className={`admin-nav-icon ${active ? 'admin-nav-icon-active' : ''}`} aria-hidden="true">
    <Icon size={16} strokeWidth={1.9} />
  </span>;
}
