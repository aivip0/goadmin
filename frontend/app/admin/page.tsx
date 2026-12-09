'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity, ArrowUpRight, Bell, Clock3, FileText, Folder, Images, KeyRound, LayoutDashboard, ListTree,
  LogIn, Monitor, Puzzle, RefreshCw, ScrollText, Settings2, ShieldCheck, UsersRound, Workflow, type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { logout, AuthError, type AdminUser } from '@/services/auth';
import { AdminShell } from '@/components/admin-shell';
import { has, type Access, type MenuNode } from '@/services/admin';
import { loadDashboard, type ActivityPage, type DashboardSummary, type DashboardTrends } from '@/services/dashboard';
import { useLocale } from '@/components/locale-provider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { adminHref, adminLoginHref, useAdminBasePath } from '@/lib/admin-path';

const pagePermissions: Record<string,string> = { '/admin':'dashboard:view', '/admin/users':'users:view', '/admin/roles':'roles:view', '/admin/permissions':'permissions:view', '/admin/menus':'menus:view', '/admin/settings':'settings:view', '/admin/media':'media:view', '/admin/audit-logs':'audit:view', '/admin/login-logs':'login_logs:view' };

function quickLinkIcon(path: string) {
  const paths = [
    ['/admin/users', UsersRound], ['/admin/roles', ShieldCheck], ['/admin/permissions', KeyRound],
    ['/admin/menus', ListTree], ['/admin/settings', Settings2], ['/admin/media', Images],
    ['/admin/articles/categories', Folder], ['/admin/articles', FileText], ['/admin/notifications', Bell],
    ['/admin/audit-logs', ScrollText], ['/admin/login-logs', LogIn], ['/admin/api-keys', KeyRound],
    ['/admin/jobs', Workflow], ['/admin/plugins', Puzzle], ['/admin', LayoutDashboard],
  ] as const;
  return paths.find(([prefix]) => path === prefix || (prefix !== '/admin' && path.startsWith(`${prefix}/`)))?.[1] ?? ArrowUpRight;
}

function quickLinks(menus: MenuNode[], access: Access): { id: string; name: string; path: string }[] {
  const links: { id: string; name: string; path: string }[] = [];
  const visit = (nodes: MenuNode[]) => nodes.forEach(node => {
    if (node.menu_type === 'page' && node.path && node.path !== '/admin' && pagePermissions[node.path] && has(access, pagePermissions[node.path])) links.push({id:node.id,name:node.name,path:node.path});
    visit(node.children ?? []);
  });
  visit(menus);
  return links;
}

export default function AdminHome() {
  return <AdminShell permission="dashboard:view" title="管理概览">{(access,user,menus)=><Dashboard access={access} user={user} menus={menus}/>}</AdminShell>;
}

function Dashboard({access,user,menus}:{access:Access;user:AdminUser;menus:MenuNode[]}) {
  const { locale, t } = useLocale();
  const router=useRouter();
  const adminBasePath=useAdminBasePath();
  const [range,setRange]=useState<'7d'|'30d'>('7d');
  const [page,setPage]=useState(1);
  const [revision,setRevision]=useState(0);
  const [data,setData]=useState<[DashboardSummary,ActivityPage,DashboardTrends]|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [working,setWorking]=useState(false);
  const [signoutError,setSignoutError]=useState('');

  useEffect(()=>{
    let alive=true;
    loadDashboard(range,page).then(result=>{if(alive){setData(result);setError('');setLoading(false);}})
      .catch((e:unknown)=>{if(!alive)return;if(e instanceof AuthError && e.status===401){router.replace(adminLoginHref(window.location.pathname));return;}setError(t('无法获取仪表盘数据，请重试。'));setLoading(false);});
    return()=>{alive=false;};
  },[range,page,revision,router,t]);
  const reload=useCallback(()=>{setLoading(true);setError('');setRevision(n=>n+1);},[]);
  const selectRange=(value:'7d'|'30d')=>{setLoading(true);setRange(value);};
  const changePage=(value:number)=>{setLoading(true);setPage(value);};
  const signOut=async(all:boolean)=>{
    setWorking(true);setSignoutError('');
    try{await logout(all);router.replace(adminLoginHref(window.location.pathname));}
    catch(e){setSignoutError(e instanceof Error?t(e.message):t('退出失败，请重试。'));}
    finally{setWorking(false);}
  };
  const links=quickLinks(menus,access);
  const [summary,activity,trends]=data??[];
  const max=Math.max(1,...(trends?.points??[]).map(p=>p.count));
  const trendTotal=trends?.points.reduce((sum,point)=>sum+point.count,0)??0;
  const trendAverage=trends?.points.length?Math.round((trendTotal/trends.points.length)*10)/10:0;
  const stats: Array<{
    label: string;
    value: string | number;
    detail: string;
    icon: LucideIcon;
    tone: string;
    size: 'wide' | 'standard' | 'half';
    meter?: number;
  }> = summary ? [
    {
      label:t('管理员'), value:summary.administrators, icon:UsersRound, tone:'primary', size:'wide',
      detail:locale === 'en-US' ? `${summary.active_administrators} active` : `${summary.active_administrators} 位启用`,
      meter:summary.administrators?summary.active_administrators/summary.administrators*100:0,
    },
    {label:t('角色'),value:summary.roles,detail:locale === 'en-US' ? `${summary.active_roles} active` : `${summary.active_roles} 个启用`,icon:ShieldCheck,tone:'roles',size:'standard'},
    {label:t('安全事件'),value:summary.security_events,detail:t('已记录操作'),icon:Activity,tone:'security',size:'standard'},
    {label:t('登录成功'),value:summary.login_successes,detail:t('累计认证成功'),icon:ShieldCheck,tone:'success',size:'half'},
    {label:t('登录失败'),value:summary.login_failures,detail:t('含限流拒绝'),icon:Activity,tone:'failure',size:'half'},
    {label:t('服务状态'),value:t(summary.service==='ready'?'正常':'暂不可用'),detail:t('数据库及迁移就绪检查'),icon:Monitor,tone:'service',size:'half'},
  ] : [];

  return <div className="space-y-5 pb-10">
    <section className="dashboard-welcome" aria-label="当前会话">
      <div className="dashboard-welcome-copy">
        <p className="dashboard-welcome-eyebrow"><span className="dashboard-live-pill">{summary?.service==='ready'?t('正常'):t('暂不可用')}</span>{t('当前会话 · 概览')}</p>
        <h2>{t('你好，')}{user.display_name||user.username}</h2>
        <p>{t('已连接管理员账号 · 数据来自当前数据库')}</p>
      </div>
      <div className="dashboard-welcome-actions">
        <Button variant="outline" onClick={reload} disabled={loading}><RefreshCw size={16} aria-hidden="true"/>{t('刷新数据')}</Button>
      </div>
    </section>
    {error&&<section role="alert" className="admin-panel flex flex-wrap items-center gap-3 text-sm text-[var(--bad)]"><p>{error}</p><Button variant="outline" onClick={reload}>{t('重试')}</Button></section>}
    {loading&&<section role="status" aria-live="polite"><p className="sr-only">{t('正在加载真实统计数据…')}</p><div className="dashboard-skeleton-grid" aria-hidden="true">{[0,1,2].map(item=><div className="dashboard-skeleton" key={item}><span/><span/><span/></div>)}</div></section>}
    {!loading&&!error&&summary&&activity&&trends&&<>
      <section aria-label="管理统计" className="dashboard-metrics">
        {stats.map(stat=>{
          const Icon=stat.icon;
          return <Card key={stat.label} role="article" className={`dashboard-stat-card dashboard-stat-card--${stat.tone} dashboard-stat-card--${stat.size}`}>
            <CardHeader className="dashboard-stat-header"><CardTitle className="dashboard-stat-title">{stat.label}</CardTitle><span className="dashboard-stat-icon"><Icon size={17} strokeWidth={1.9} aria-hidden="true"/></span></CardHeader>
            <CardContent className="dashboard-stat-content">
              <p className="dashboard-stat-value">{stat.value}</p>
              <p className="dashboard-stat-meta">{stat.detail}</p>
              {stat.meter!==undefined&&<div className="dashboard-stat-meter" aria-hidden="true"><span style={{width:`${Math.max(0,Math.min(100,stat.meter))}%`}}/></div>}
            </CardContent>
          </Card>;
        })}
      </section>
      <div className="dashboard-primary-grid">
        <section className="admin-panel min-w-0" aria-label={t('安全事件趋势')}>
          <div className="dashboard-panel-heading">
            <div><h2>{t('安全事件趋势')}</h2><p>{t('按 UTC 日期汇总，包含今天')}</p></div>
            <div className="dashboard-range" role="group" aria-label={t('趋势时间范围')}>
              <Button variant={range==='7d'?'default':'ghost'} aria-pressed={range==='7d'} onClick={()=>selectRange('7d')}>{t('7 天')}</Button>
              <Button variant={range==='30d'?'default':'ghost'} aria-pressed={range==='30d'} onClick={()=>selectRange('30d')}>{t('30 天')}</Button>
            </div>
          </div>
          <div className="dashboard-chart-summary"><strong>{trendTotal}</strong><span>{locale === 'en-US' ? `events · ${trendAverage}/day average` : `次事件 · 日均 ${trendAverage} 次`}</span></div>
          {trends.points.every(point=>point.count===0)?<p className="mt-4 text-sm text-muted-foreground">{t('所选时间内暂无安全事件。')}</p>:null}
          <div className="dashboard-chart" role="img" aria-label={locale === 'en-US' ? `Security events over ${trends.points.length} days; ${trendTotal} total` : `过去 ${trends.points.length} 天的安全事件趋势；总计 ${trendTotal} 次`}>
            {trends.points.map(point=><div key={point.date} title={locale === 'en-US' ? `${point.date} UTC: ${point.count} events` : `${point.date} UTC：${point.count} 次`} className="dashboard-chart-column" aria-hidden="true">{trends.points.length<=7&&<span className="dashboard-chart-value">{point.count}</span>}<div className="dashboard-chart-bar" style={{height:`${Math.max(point.count?7:2,point.count/max*100)}%`}}/></div>)}
          </div>
          <div className="dashboard-chart-dates"><span>{trends.points[0]?.date}</span><span>{trends.points.at(-1)?.date} · UTC</span></div>
          <details className="dashboard-chart-details"><summary>{t('查看每日数据')}</summary><ul className="mt-2 grid max-h-40 gap-1 overflow-auto sm:grid-cols-2">{trends.points.map(p=><li key={p.date}>{p.date} UTC · {p.count} {locale === 'en-US' ? 'events' : '次'}</li>)}</ul></details>
        </section>
        <section className="admin-panel" aria-label={t('快捷导航')}>
          <div className="dashboard-panel-heading"><div><h2>{t('快捷导航')}</h2><p>{t('依据当前角色和菜单授权')}</p></div><ArrowUpRight size={16} className="text-muted-foreground" aria-hidden="true"/></div>
          {links.length?<div className="dashboard-quick-grid">{links.map(link=>{const Icon=quickLinkIcon(link.path);return <Link key={link.id} href={adminHref(link.path, adminBasePath)} className="dashboard-quick-link"><span className="dashboard-quick-icon"><Icon size={15} aria-hidden="true"/></span><span className="dashboard-quick-label">{t(link.name)}</span><ArrowUpRight className="dashboard-quick-arrow" size={13} aria-hidden="true"/></Link>;})}</div>:<p className="mt-5 text-sm text-muted-foreground">{t('当前没有可访问的快捷入口。')}</p>}
        </section>
      </div>
      <section className="admin-panel min-w-0" aria-label={t('登录事件趋势')}>
        <div className="dashboard-panel-heading"><div><h2>{t('登录事件趋势')}</h2><p>{locale === 'en-US' ? `Last ${trends.login_successes.length} days · UTC · success and failure (including rate limits)` : `最近 ${trends.login_successes.length} 天 · UTC · 成功与失败（含限流）`}</p></div><Clock3 size={16} className="text-muted-foreground" aria-hidden="true"/></div>
        <div className="dashboard-login-grid">{trends.login_successes.map(point=>{
          const failures=trends.login_failures.find(item=>item.date===point.date)?.count??0;
          return <div key={point.date} className="dashboard-login-event"><time dateTime={point.date}>{point.date}</time><div className="dashboard-login-values"><span className="dashboard-login-success">{point.count} {t('成功')}</span><span className="dashboard-login-separator">/</span><span className="dashboard-login-failure">{failures} {t('失败')}</span></div></div>;
        })}</div>
      </section>
      <section className="admin-panel" aria-label={t('最近操作')}>
        <div className="dashboard-panel-heading"><div><h2>{t('最近操作')}</h2><p>{locale === 'en-US' ? `Security event records · ${activity.total} total` : `安全事件记录 · 共 ${activity.total} 条`}</p></div><span className="text-xs text-muted-foreground">{t('时间均为 UTC')}</span></div>
        {activity.items.length?<ul className="dashboard-activity-list">{activity.items.map(item=><li key={item.id} className="dashboard-activity-item"><span className="dashboard-activity-marker" aria-hidden="true">{item.actor.slice(0,1)||'A'}</span><div className="dashboard-activity-copy"><strong>{item.actor}</strong><p>{item.action} · {item.target_type}</p></div><time dateTime={item.created_at}>{new Date(item.created_at).toISOString().replace('T',' ').slice(0,19)} UTC</time></li>)}</ul>:<p className="mt-5 text-sm text-muted-foreground">{t('暂无操作记录。')}</p>}
        {activity.total>activity.page_size&&<div className="mt-4 flex items-center justify-end gap-3 text-sm"><Button variant="outline" disabled={page===1} onClick={()=>changePage(page-1)}>{t('上一页')}</Button><span>{locale === 'en-US' ? `Page ${page} of ${Math.ceil(activity.total/activity.page_size)}` : `第 ${page} / ${Math.ceil(activity.total/activity.page_size)} 页`}</span><Button variant="outline" disabled={page>=Math.ceil(activity.total/activity.page_size)} onClick={()=>changePage(page+1)}>{t('下一页')}</Button></div>}
      </section>
    </>}
    {signoutError&&<p role="alert" className="text-sm text-[var(--bad)]">{signoutError}</p>}
    <section className="flex flex-wrap gap-3 border-t border-border pt-5" aria-label={t('会话操作')}><Button variant="ghost" disabled={working} onClick={()=>void signOut(true)}><Monitor/>{t('退出所有设备')}</Button></section>
  </div>;
}
