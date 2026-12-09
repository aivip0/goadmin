'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Activity, ChevronRight, Languages, LoaderCircle, LogOut, Menu, Moon, Sun, UserRound, X } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
import { AuthError, currentUser, logout, type AdminUser } from '@/services/auth';
import { AdminNav } from '@/components/admin-nav';
import { adminRequest, has, type Access, type MenuNode } from '@/services/admin';
import { useLocale, type Locale } from '@/components/locale-provider';
import { adminHref, adminLoginHref, normalizeAdminPath, useAdminBasePath } from '@/lib/admin-path';

function findMenuName(menus: MenuNode[], path: string): string | undefined {
  for (const menu of menus) {
    if (menu.path && (menu.path === path || (menu.path !== '/admin' && path.startsWith(`${menu.path}/`)))) return menu.name;
    const nested = findMenuName(menu.children ?? [], path);
    if (nested) return nested;
  }
  return undefined;
}

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  return <Button variant="ghost" size="icon" aria-label="Toggle color theme" title="Toggle color theme" onClick={() => setTheme(dark ? 'light' : 'dark')}>
    <Sun className="hidden dark:block" aria-hidden="true" /><Moon className="block dark:hidden" aria-hidden="true" />
  </Button>;
}

function LanguageButton() {
  const { locale, setLocale } = useLocale();
  const next: Locale = locale === 'zh-CN' ? 'en-US' : 'zh-CN';
  return <Button variant="ghost" size="icon" aria-label={locale === 'zh-CN' ? 'Switch language to English' : '切换语言为简体中文'} title={next === 'en-US' ? 'English' : '简体中文'} onClick={() => setLocale(next)}>
    <Languages aria-hidden="true" />
  </Button>;
}

export function AdminShell({ permission, title, children }: { permission?: string; title: string; children: (access: Access, user: AdminUser, menus: MenuNode[]) => ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const adminBasePath = useAdminBasePath();
  const { t } = useLocale();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [menus, setMenus] = useState<MenuNode[] | null>(null);
  const [error, setError] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const activeName = useMemo(() => menus ? findMenuName(menus, normalizeAdminPath(pathname, adminBasePath)) : undefined, [menus, pathname, adminBasePath]);

  useEffect(() => {
    let alive = true;
    currentUser().then(async current => {
      const effective = await adminRequest<Access>('permissions/effective');
      const navigation = await adminRequest<MenuNode[]>('menus/my');
      if (alive) { setUser(current); setAccess(effective); setMenus(navigation); }
    }).catch((e: unknown) => {
      if (!alive) return;
      if (e instanceof AuthError && e.status === 401) router.replace(adminLoginHref(window.location.pathname));
      else setError('暂时无法加载管理权限，请刷新重试。');
    });
    return () => { alive = false; };
  }, [router]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [mobileOpen]);

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');
    try {
      await logout();
      router.replace(adminLoginHref(window.location.pathname));
      router.refresh();
    } catch {
      setSignOutError(t('退出失败，请重试。'));
    } finally {
      setSigningOut(false);
    }
  };

  const navigation = error
    ? <div role="alert" className="space-y-2 px-3 text-sm text-[var(--bad)]"><p>{t('暂时无法加载管理权限，请刷新重试。')}</p><Button variant="outline" onClick={() => location.reload()}>{t('重试')}</Button></div>
    : menus === null
      ? <p role="status" className="px-3 text-sm text-muted-foreground">{t('正在加载菜单…')}</p>
      : menus.length
        ? <AdminNav menus={menus} onNavigate={() => setMobileOpen(false)} />
        : <p className="px-3 text-sm text-muted-foreground">{t('当前账号没有已分配的菜单。')}</p>;

  return <div className="admin-shell min-h-screen">
    <aside aria-label={t('侧边导航')} className="admin-sidebar admin-sidebar-desktop fixed inset-y-0 left-0 z-40 hidden w-[272px] flex-col lg:flex">
      <Link href={adminHref('/admin', adminBasePath)} className="admin-sidebar-brand">
        <span className="admin-brand-mark"><Activity size={19} aria-hidden="true" /></span>
        <span className="admin-brand-name">GoAdmin <span>Kit</span></span>
        <span className="admin-brand-badge">ADMIN</span>
      </Link>
      <div className="admin-sidebar-nav">
        {navigation}
      </div>
      <div className="admin-sidebar-footer">
        <Link href={adminHref('/admin/profile', adminBasePath)} className="admin-sidebar-account">
          <span className="admin-sidebar-avatar"><UserRound size={17} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{user?.display_name || user?.username || 'GoAdmin'}</span><span className="block text-xs text-muted-foreground">{t('个人资料')}</span></span>
          <ChevronRight size={15} className="admin-sidebar-account-arrow" aria-hidden="true" />
        </Link>
      </div>
    </aside>

    {mobileOpen && <div className="fixed inset-0 z-50 lg:hidden" role="presentation">
      <button className="admin-mobile-scrim absolute inset-0" aria-label={t('关闭')} onClick={() => setMobileOpen(false)} />
      <aside aria-label={t('侧边导航')} className="admin-sidebar admin-sidebar-mobile absolute inset-y-0 left-0 flex w-[min(86vw,316px)] flex-col">
        <div className="admin-sidebar-brand">
          <Link href={adminHref('/admin', adminBasePath)} className="flex min-w-0 items-center gap-3">
            <span className="admin-brand-mark"><Activity size={19} aria-hidden="true" /></span>
            <span className="admin-brand-name">GoAdmin <span>Kit</span></span>
          </Link>
          <Button variant="ghost" size="icon" aria-label={t('关闭')} onClick={() => setMobileOpen(false)}><X aria-hidden="true" /></Button>
        </div>
        <div className="admin-sidebar-nav">{navigation}</div>
        <div className="admin-sidebar-footer">
          <Link href={adminHref('/admin/profile', adminBasePath)} className="admin-sidebar-account" onClick={() => setMobileOpen(false)}>
            <span className="admin-sidebar-avatar"><UserRound size={17} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{user?.display_name || user?.username || 'GoAdmin'}</span><span className="block text-xs text-muted-foreground">{t('个人资料')}</span></span>
            <ChevronRight size={15} className="admin-sidebar-account-arrow" aria-hidden="true" />
          </Link>
        </div>
      </aside>
    </div>}

    <div className="min-h-screen lg:pl-[272px]">
      <header className="admin-topbar sticky top-0 z-30 flex h-[72px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Button className="lg:hidden" variant="ghost" size="icon" aria-label={t('打开导航')} onClick={() => setMobileOpen(true)}><Menu aria-hidden="true" /></Button>
          <nav aria-label="Breadcrumb" className="admin-breadcrumb flex min-w-0 items-center gap-2 text-sm">
            <Link href={adminHref('/admin', adminBasePath)} className="hidden text-muted-foreground hover:text-foreground sm:inline">{t('工作区')}</Link>
            <ChevronRight className="hidden size-4 text-muted-foreground sm:block" aria-hidden="true" />
            <span className="truncate font-medium">{t(activeName ?? title)}</span>
          </nav>
        </div>
        <div className="admin-toolbar flex shrink-0 items-center gap-1">
          <LanguageButton />
          <ThemeButton />
          <div className="mx-1 hidden h-6 w-px bg-border sm:block" />
          <Link href={adminHref('/admin/profile', adminBasePath)} className="admin-header-profile flex min-w-0 items-center gap-2 px-2 py-1.5" aria-label={t('个人资料')} title={t('个人资料')}>
            <span className="hidden max-w-36 truncate text-sm font-medium sm:inline">{user?.display_name || user?.username || ''}</span>
            <span className="admin-header-avatar flex size-8 items-center justify-center rounded-full"><UserRound size={16} aria-hidden="true" /></span>
          </Link>
          <Button variant="ghost" disabled={signingOut} onClick={() => void signOut()} aria-label={t('退出登录')} title={t('退出登录')}>
            {signingOut ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <LogOut aria-hidden="true" />}
            <span className="hidden xl:inline">{t('退出登录')}</span>
          </Button>
        </div>
      </header>
      {signOutError && <div role="alert" className="admin-alert fixed right-4 top-20 z-50 max-w-sm p-3 text-sm text-[var(--bad)]">{signOutError}</div>}
      <main id="main-content" tabIndex={-1} className="admin-shell-scroll mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="admin-page-content">
          <div className="admin-page-heading mb-6 sm:mb-7">
            <div>
              <p>{t('GoAdmin Kit 管理控制台')}</p>
              <h1>{t(title)}</h1>
            </div>
            <span className="admin-page-heading-mark" aria-hidden="true"><Activity size={18} /></span>
          </div>
          {error ? <div role="alert" className="text-sm text-[var(--bad)]">{t('无法加载菜单或权限，请重试。')}</div>
            : !user || !access || !menus ? <p role="status" className="text-sm text-muted-foreground">{t('正在验证登录状态…')}</p>
              : permission && !has(access, permission)
                ? <section role="alert" className="admin-panel max-w-xl"><h2 className="font-semibold">{t('没有访问此页面的权限。')}</h2><p className="mt-2 text-sm text-muted-foreground">{t('请使用已授权的导航项目，或联系管理员调整角色权限。')}</p></section>
                : children(access, user, menus)}
        </div>
      </main>
    </div>
  </div>;
}
