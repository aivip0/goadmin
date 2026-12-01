import { expect, it, vi } from 'vitest';
import { AuthError, confirmMFA, login, setupMFA, verifyMFA } from '@/services/auth';

function envelope(data: unknown, code = 0, status = 200): Response {
  return new Response(JSON.stringify({ code, message: code === 0 ? 'ok' : 'request rejected', data }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

it('keeps MFA challenges in memory and refreshes CSRF for every challenge mutation', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(envelope({ csrf_token: 'csrf-login', expires_in: 3600 }))
    .mockResolvedValueOnce(envelope({ mfa_required: true, setup_required: true, challenge_token: 'challenge-one' }))
    .mockResolvedValueOnce(envelope({ csrf_token: 'csrf-setup', expires_in: 3600 }))
    .mockResolvedValueOnce(envelope({ otpauth_uri: 'otpauth://totp/example', secret: 'JBSWY3DPEHPK3PXP' }))
    .mockResolvedValueOnce(envelope({ csrf_token: 'csrf-confirm', expires_in: 3600 }))
    .mockResolvedValueOnce(envelope({ mfa_required: false, user: { id: 'user-one', username: 'admin', email: 'admin@example.test', display_name: 'Admin' } }));
  vi.stubGlobal('fetch', fetchMock);

  const challenge = await login('admin', 'dedicated password');
  expect(challenge).toEqual({ mfa_required: true, setup_required: true, challenge_token: 'challenge-one' });
  const setup = await setupMFA('challenge-one');
  expect(setup.secret).toBe('JBSWY3DPEHPK3PXP');
  const user = await confirmMFA('challenge-one', '123456');
  expect(user.username).toBe('admin');

  const calls = fetchMock.mock.calls as [string, RequestInit][];
  expect(calls.map(([url]) => url)).toEqual([
    '/api/v1/auth/csrf',
    '/api/v1/auth/login',
    '/api/v1/auth/csrf',
    '/api/v1/auth/mfa/setup',
    '/api/v1/auth/csrf',
    '/api/v1/auth/mfa/confirm',
  ]);
  expect(new Headers(calls[1][1].headers).get('X-CSRF-Token')).toBe('csrf-login');
  expect(new Headers(calls[3][1].headers).get('X-CSRF-Token')).toBe('csrf-setup');
  expect(new Headers(calls[5][1].headers).get('X-CSRF-Token')).toBe('csrf-confirm');
  expect(JSON.stringify(challenge)).not.toContain('localStorage');
});

it('reports an invalid MFA code without revealing challenge details', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(envelope({ csrf_token: 'csrf-verify', expires_in: 3600 }))
    .mockResolvedValueOnce(envelope(null, 40102, 401)));

  await expect(verifyMFA('challenge-verify', '654321')).rejects.toEqual(
    expect.objectContaining<Partial<AuthError>>({ status: 401, code: 40102, message: '动态验证码不正确，请重试。' }),
  );
});

it('identifies a replayed code and an expired MFA challenge', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(envelope({ csrf_token: 'csrf-replay', expires_in: 3600 }))
    .mockResolvedValueOnce(envelope(null, 40103, 401))
    .mockResolvedValueOnce(envelope({ csrf_token: 'csrf-expired', expires_in: 3600 }))
    .mockResolvedValueOnce(envelope(null, 40100, 401)));

  await expect(verifyMFA('challenge-replay', '123456')).rejects.toEqual(
    expect.objectContaining<Partial<AuthError>>({
      status: 401,
      code: 40103,
      message: '该验证码已经使用过，请等待 Microsoft Authenticator 显示下一个验证码。',
    }),
  );
  await expect(verifyMFA('challenge-expired', '654321')).rejects.toEqual(
    expect.objectContaining<Partial<AuthError>>({
      status: 401,
      code: 40100,
      message: '验证会话已过期或尝试次数已用完，请重新输入用户名和密码。',
    }),
  );
});
