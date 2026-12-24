'use client';
import { useState } from 'react';
import Link from 'next/link';
import AuthLayout from '@/components/AuthLayout';
import { api } from '@/lib/api';
import { ErrorNote, Notice } from '@/components/ui';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const res = await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }), auth: false });
      setSent(res);
    } catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <AuthLayout title="Reset your password" subtitle="Enter your account email to request a reset token." footer={<Link href="/login" className="sp-link">Back to sign in</Link>}>
      {sent ? (
        <div className="space-y-4">
          <Notice tone="success">{sent.message}</Notice>
          {sent.resetToken && (
            <div className="space-y-2">
              <div className="text-xs text-muted">Mail delivery is not configured on this panel. Use this one-time reset link:</div>
              <Link href={`/reset-password?token=${sent.resetToken}`} className="sp-btn sp-btn-primary w-full">Open reset page</Link>
            </div>
          )}
          <Link href="/login" className="sp-btn sp-btn-ghost w-full">Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <ErrorNote error={error} />
          <label className="block">
            <span className="sp-label">Email address</span>
            <input className="sp-input" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button disabled={busy} className="sp-btn sp-btn-primary w-full py-2.5">{busy ? 'Sending…' : 'Request reset'}</button>
        </form>
      )}
    </AuthLayout>
  );
}
