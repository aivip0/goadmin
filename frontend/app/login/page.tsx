'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, ArrowRight, Check, Copy, Eye, EyeOff, KeyRound, LockKeyhole, LoaderCircle, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/button';
import { AuthError, confirmMFA, currentUser, login, setupMFA, verifyMFA, type MFASetup } from '@/services/auth';
import { useLocale } from '@/components/locale-provider';
import { adminHref } from '@/lib/admin-path';

const schema = z.object({ username: z.string().trim().min(3, '请输入用户名').max(64), password: z.string().min(1, '请输入密码') });
type Form = z.infer<typeof schema>;
type MFAState = { kind: 'setup'; challenge: string; setup: MFASetup } | { kind: 'verify'; challenge: string };

export default function Login() {
  const { locale, setLocale, t } = useLocale();
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [visible, setVisible] = useState(false);
  const [failure, setFailure] = useState('');
  const [challenge, setChallenge] = useState('');
  const [mfa, setMfa] = useState<MFAState | null>(null);
  const [mfaCode, setMFACode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaFailure, setMfaFailure] = useState('');
  const [copied, setCopied] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema) });
  const adminHome = () => adminHref('/admin', window.location.pathname);
  useEffect(() => { let active = true; void currentUser().then(() => { if (active) router.replace(adminHref('/admin', window.location.pathname)); }).catch(() => { if (active) setChecking(false); }); return () => { active = false; }; }, [router]);

  const passwordSubmit = handleSubmit(async (values) => {
    setFailure(''); setMfaFailure(''); setMfa(null); setChallenge(''); setMFACode('');
    try {
      const result = await login(values.username, values.password);
      if (!result.mfa_required) { router.replace(adminHome()); return; }
      setChallenge(result.challenge_token);
      if (!result.setup_required) { setMfa({ kind: 'verify', challenge: result.challenge_token }); return; }
      setMfaBusy(true);
      try {
        const setup = await setupMFA(result.challenge_token);
        setMfa({ kind: 'setup', challenge: result.challenge_token, setup });
      } catch (error) {
        setFailure(error instanceof Error ? error.message : '无法开始 MFA 绑定，请重试。');
      } finally { setMfaBusy(false); }
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '登录失败，请稍后重试。');
    }
  });

  const retrySetup = async () => {
    if (!challenge) return;
    setMfaBusy(true); setMfaFailure(''); setCopied(false);
    try {
      const setup = await setupMFA(challenge);
      setMfa({ kind: 'setup', challenge, setup });
    } catch (error) {
      setMfaFailure(error instanceof Error ? error.message : '无法开始 MFA 绑定，请重试。');
    } finally { setMfaBusy(false); }
  };

  const submitMFA = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!mfa || !/^\d{6}$/.test(mfaCode)) { setMfaFailure('请输入验证器显示的 6 位数字。'); return; }
    setMfaBusy(true); setMfaFailure('');
    try {
      if (mfa.kind === 'setup') await confirmMFA(mfa.challenge, mfaCode);
      else await verifyMFA(mfa.challenge, mfaCode);
      router.replace(adminHome());
    } catch (error) {
      if (error instanceof AuthError && error.status === 401 && error.code !== 40102 && error.code !== 40103) {
        setFailure(error.message);
        reset();
        return;
      }
      setMfaFailure(error instanceof Error ? error.message : '验证失败，请重试。');
    } finally { setMfaBusy(false); }
  };

  const reset = () => {
    setChallenge(''); setMfa(null); setMFACode(''); setMfaFailure(''); setCopied(false);
  };

  const copySecret = async () => {
    if (mfa?.kind !== 'setup') return;
    try {
      await navigator.clipboard.writeText(mfa.setup.secret);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { setMfaFailure('无法复制密钥，请手动选择并复制。'); }
  };

  return <main className="flex min-h-screen flex-col bg-background">
    <header className="border-b border-border bg-[var(--surface)]"><div className="mx-auto flex min-h-18 max-w-5xl items-center justify-between px-5 sm:px-8"><Link href="/" className="inline-flex items-center gap-3 text-lg font-semibold"><span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground"><LockKeyhole size={20} aria-hidden="true" /></span>GoAdmin Kit</Link><Button variant="ghost" onClick={() => setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN')}>{locale === 'zh-CN' ? 'English' : '简体中文'}</Button></div></header>
    <div className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-5 py-12 sm:px-8">
      <div className="admin-panel w-full max-w-[440px] px-6 py-8 sm:px-8">
        <p className="mb-3 text-xs font-semibold uppercase text-muted-foreground">{t(mfa ? '双重验证' : '管理员访问')}</p>
        <h1 className="text-3xl font-semibold">{t(mfa ? (mfa.kind === 'setup' ? '绑定验证器' : '输入动态验证码') : '登录管理后台')}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{t(mfa ? (mfa.kind === 'setup' ? '使用验证器扫描或手动添加密钥，然后输入当前 6 位验证码。' : '输入身份验证器当前显示的 6 位验证码。') : '使用已初始化的管理员账号继续。')}</p>
        {checking ? <div role="status" className="mt-10 flex items-center gap-3 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />{t('正在检查登录状态')}</div> :
          mfa ? <form className="mt-9 space-y-5" onSubmit={event => void submitMFA(event)} noValidate>
            {mfa.kind === 'setup' && <div className="space-y-4 rounded-lg border border-border bg-muted/35 p-4">
              <div className="flex items-center justify-center gap-2 text-sm font-medium"><ShieldCheck size={18} aria-hidden="true" />{t('扫描二维码绑定 Microsoft Authenticator')}</div>
              <div className="flex justify-center"><div className="rounded-lg bg-white p-3 shadow-sm"><QRCodeSVG value={mfa.setup.otpauth_uri} size={190} level="M" marginSize={2} bgColor="#FFFFFF" fgColor="#000000" title={t('Microsoft Authenticator 绑定二维码')} /></div></div>
              <p className="text-center text-xs text-muted-foreground">{t('打开 Microsoft Authenticator，选择“添加账户”并扫描二维码。')}</p>
              <details className="rounded-md border border-border bg-background/60 px-3 py-2">
                <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium"><KeyRound size={16} aria-hidden="true" />{t('无法扫码？手动添加密钥')}</summary>
                <div className="mt-3 space-y-3">
                  <div className="flex gap-2"><input aria-label={t('MFA 密钥')} readOnly value={mfa.setup.secret} className="auth-input min-w-0 font-mono text-xs" /><Button type="button" variant="outline" size="icon" onClick={() => void copySecret()} aria-label={t('复制密钥')} title={t('复制密钥')}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</Button></div>
                  <a href={mfa.setup.otpauth_uri} className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"><KeyRound size={16} aria-hidden="true" />{t('在验证器应用中打开')}</a>
                </div>
              </details>
              <p className="text-xs text-muted-foreground">{t('此密钥只会显示一次。请勿截图分享或通过聊天发送。')}</p>
              <p className="text-xs text-muted-foreground">{t('Microsoft Authenticator 使用手机系统时间。请开启手机时间自动同步，并在当前验证码有效期内提交。')}</p>
            </div>}
            {mfaBusy && !mfaFailure && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />{t('正在准备安全验证…')}</p>}
            <div><label htmlFor="mfa-code" className="mb-2 block text-sm font-medium">{t('6 位验证码')}</label><input id="mfa-code" autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={mfaCode} onChange={event => setMFACode(event.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={!!mfaFailure} aria-describedby={mfaFailure ? 'mfa-error' : undefined} className="auth-input text-center font-mono text-xl tracking-[.4em]" /></div>
            {mfaFailure && <div id="mfa-error" role="alert" className="space-y-2 border-l-2 border-[var(--bad)] py-1 pl-3 text-sm text-[var(--bad)]"><p>{t(mfaFailure)}</p>{mfa.kind === 'setup' && <Button type="button" variant="outline" disabled={mfaBusy} onClick={() => void retrySetup()}>{t('重新生成密钥')}</Button>}</div>}
            <Button type="submit" disabled={mfaBusy || mfaCode.length !== 6} className="h-11 w-full">{mfaBusy ? <><LoaderCircle className="animate-spin" aria-hidden="true" />{t('正在验证')}</> : <>{t(mfa.kind === 'setup' ? '确认并登录' : '验证并登录')} <ArrowRight aria-hidden="true" /></>}</Button>
            <Button type="button" variant="ghost" className="w-full" disabled={mfaBusy} onClick={reset}><ArrowLeft aria-hidden="true" />{t('返回账号登录')}</Button>
          </form> : <form className="mt-9 space-y-5" onSubmit={(event) => void passwordSubmit(event)} noValidate>
            <div><label htmlFor="username" className="mb-2 block text-sm font-medium">{t('用户名')}</label><input id="username" autoComplete="username" autoCapitalize="none" spellCheck={false} aria-invalid={!!errors.username} aria-describedby={errors.username ? 'username-error' : undefined} className="auth-input" {...register('username')} />{errors.username && <p id="username-error" role="alert" className="mt-1 text-sm text-[var(--bad)]">{t(errors.username.message ?? '')}</p>}</div>
            <div><label htmlFor="password" className="mb-2 block text-sm font-medium">{t('密码')}</label><div className="relative"><input id="password" type={visible ? 'text' : 'password'} autoComplete="current-password" aria-invalid={!!errors.password} aria-describedby={errors.password ? 'password-error' : undefined} className="auth-input pr-12" {...register('password')} /><button type="button" className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring" onClick={() => setVisible(!visible)} aria-label={t(visible ? '隐藏密码' : '显示密码')} title={t(visible ? '隐藏密码' : '显示密码')}>{visible ? <EyeOff size={19} /> : <Eye size={19} />}</button></div>{errors.password && <p id="password-error" role="alert" className="mt-1 text-sm text-[var(--bad)]">{t(errors.password.message ?? '')}</p>}</div>
            {failure && <p role="alert" className="border-l-2 border-[var(--bad)] py-1 pl-3 text-sm text-[var(--bad)]">{t(failure)}</p>}
            <Button type="submit" disabled={isSubmitting} className="h-11 w-full">{isSubmitting ? <><LoaderCircle className="animate-spin" />{t('正在登录')}</> : <>{t('登录')} <ArrowRight /></>}</Button>
          </form>}
      </div>
    </div>
  </main>;
}
