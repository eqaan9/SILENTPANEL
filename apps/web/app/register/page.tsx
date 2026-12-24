'use client';
import { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AuthLayout from '@/components/AuthLayout';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ErrorNote, Notice } from '@/components/ui';

function RegisterForm() {
  const search = useSearchParams();
  const invite = search.get('invite') ?? '';
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [publicSettings, setPublicSettings] = useState<any>(null);
  const router = useRouter();
  const { loginWithToken } = useAuth();

  useEffect(() => {
    api('/settings/public', { auth: false }).then(setPublicSettings).catch(() => setPublicSettings({ registrationEnabled: true }));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password !== confirm) { setError('Passwords do not match'); return; }
    setBusy(true);
    try {
      const res: any = await api('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, username, password, ...(invite ? { inviteToken: invite } : {}) }),
        auth: false,
      });
      loginWithToken(res.accessToken);
      router.push('/dashboard');
    } catch (err: any) { setError(err.message || 'Registration failed'); }
    finally { setBusy(false); }
  }

  const closed = publicSettings && !publicSettings.registrationEnabled && !invite;

  return (
    <AuthLayout
      title="Create your account"
      subtitle={invite ? 'You were invited to join SILENTPANEL.' : 'Start hosting a Minecraft server in minutes.'}
      footer={<>Already have an account? <Link href="/login" className="sp-link">Sign in</Link></>}
    >
      {publicSettings === null ? (
        <div className="text-sm text-muted">Checking registration status…</div>
      ) : closed ? (
        <div className="space-y-4">
          <Notice tone="warning">Registration is currently closed by the administrator. Ask for an invitation link to create an account.</Notice>
          <Link href="/login" className="sp-btn sp-btn-ghost w-full">Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <ErrorNote error={error} />
          {publicSettings?.registrationRequireInvite && invite && <Notice tone="primary">Invitation detected. Use the invited email address.</Notice>}
          <label className="block">
            <span className="sp-label">Username</span>
            <input className="sp-input" required minLength={3} maxLength={32} placeholder="Steve" value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label className="block">
            <span className="sp-label">Email address</span>
            <input className="sp-input" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block">
            <span className="sp-label">Password</span>
            <input className="sp-input" type="password" required minLength={8} placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="block">
            <span className="sp-label">Confirm password</span>
            <input className="sp-input" type="password" required minLength={8} placeholder="Repeat password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          <button disabled={busy} className="sp-btn sp-btn-primary w-full py-2.5">{busy ? 'Creating account…' : 'Create account'}</button>
        </form>
      )}
    </AuthLayout>
  );
}

export default function RegisterPage() {
  return <Suspense fallback={<AuthLayout title="Create your account"><div className="text-sm text-muted">Loading…</div></AuthLayout>}><RegisterForm /></Suspense>;
}
