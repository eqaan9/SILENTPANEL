'use client';
import { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AuthLayout from '@/components/AuthLayout';
import { api } from '@/lib/api';
import { ErrorNote, Notice } from '@/components/ui';

function ResetPasswordForm() {
  const search = useSearchParams();
  const [token, setToken] = useState(search.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password !== confirm) { setError('Passwords do not match'); return; }
    setBusy(true);
    try {
      await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }), auth: false });
      setDone(true);
      setTimeout(() => router.push('/login'), 1500);
    } catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <AuthLayout title="Choose a new password" footer={<Link href="/login" className="sp-link">Back to sign in</Link>}>
      {done ? (
        <Notice tone="success">Password updated. Redirecting to sign in…</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <ErrorNote error={error} />
          <label className="block">
            <span className="sp-label">Reset token</span>
            <input className="sp-input font-mono text-xs" required value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste your reset token" />
          </label>
          <label className="block">
            <span className="sp-label">New password</span>
            <input className="sp-input" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
          </label>
          <label className="block">
            <span className="sp-label">Confirm new password</span>
            <input className="sp-input" type="password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          <button disabled={busy} className="sp-btn sp-btn-primary w-full py-2.5">{busy ? 'Updating…' : 'Update password'}</button>
        </form>
      )}
    </AuthLayout>
  );
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<AuthLayout title="Choose a new password"><div className="text-sm text-muted">Loading…</div></AuthLayout>}><ResetPasswordForm /></Suspense>;
}
