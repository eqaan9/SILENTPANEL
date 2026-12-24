'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AuthLayout from '@/components/AuthLayout';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ErrorNote } from '@/components/ui';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [need2fa, setNeed2fa] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { loginWithToken, user } = useAuth();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const res: any = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, ...(need2fa ? { twoFactorCode } : {}) }),
        auth: false,
      });
      loginWithToken(res.accessToken);
      router.push(res.user?.role === 'owner' || res.user?.role === 'administrator' ? '/admin' : '/dashboard');
    } catch (err: any) {
      const msg = err.message || 'Login failed';
      if (/two-factor/i.test(msg)) setNeed2fa(true);
      setError(msg);
    } finally { setBusy(false); }
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to manage your Minecraft servers."
      footer={<>New to SILENTPANEL? <Link href="/register" className="sp-link">Create an account</Link></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <ErrorNote error={error} />
        <label className="block">
          <span className="sp-label">Email address</span>
          <input className="sp-input" type="email" autoComplete="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block">
          <span className="sp-label">Password</span>
          <input className="sp-input" type="password" autoComplete="current-password" required placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {need2fa && (
          <label className="block">
            <span className="sp-label">Two-factor code</span>
            <input className="sp-input tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" value={twoFactorCode} onChange={(e) => setTwoFactorCode(e.target.value)} />
            <span className="block text-[11px] text-muted mt-1">Enter the 6-digit code from your authenticator app or a backup code.</span>
          </label>
        )}
        <div className="flex items-center justify-between text-xs">
          <span />
          <Link href="/forgot-password" className="text-muted hover:text-foreground">Forgot password?</Link>
        </div>
        <button disabled={busy} className="sp-btn sp-btn-primary w-full py-2.5">{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </AuthLayout>
  );
}
