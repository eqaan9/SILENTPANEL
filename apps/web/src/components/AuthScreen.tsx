import React, { useState } from 'react';
import { Eye, EyeOff, ArrowRight, ShieldCheck, KeyRound, Mail } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { ASSETS } from '../data/seedData';
import { Button, Input } from './ui/Primitives';
import { authApi, setToken } from '../lib/api';

interface AuthScreenProps {
  publicRegistrationEnabled: boolean;
  onEnterAdmin: (email: string) => void;
  onEnterPlayer: (email: string) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

type AuthMode = 'login' | 'register' | 'reset' | '2fa';

export function AuthScreen({
  publicRegistrationEnabled,
  onEnterAdmin,
  onEnterPlayer,
  onNotify,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('aarav@silentpanel.net');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'login') {
      if (!email.trim() || !password.trim()) {
        onNotify('Missing details', 'Enter your email and password to continue.', 'warning');
        return;
      }
      try {
        const res = await authApi.login(email.trim(), password);
        setToken(res.accessToken);
        onNotify('Signed in to SilentPanel', `Welcome back, ${email}.`, 'success');
        onEnterAdmin(res.user?.email || email);
      } catch (err: any) {
        onNotify('Sign in failed', err?.message || 'Check your credentials.', 'error');
      }
    } else if (mode === 'register') {
      if (!publicRegistrationEnabled) {
        onNotify('Registration disabled', 'Public sign-ups are turned off by the administrator.', 'error');
        return;
      }
      if (!username.trim() || !email.trim() || !password.trim()) {
        onNotify('Missing details', 'Please enter username, email and password.', 'warning');
        return;
      }
      try {
        const res = await authApi.register(username.trim(), email.trim(), password);
        setToken(res.accessToken);
        onNotify('Account created', 'Entering your player workspace.', 'success');
        onEnterPlayer(res.user?.email || email);
      } catch (err: any) {
        onNotify('Registration failed', err?.message || 'Could not create account.', 'error');
      }
    } else if (mode === 'reset') {
      onNotify('Reset instructions queued', `Preview link prepared for ${email}.`, 'info');
      setMode('login');
    } else if (mode === '2fa') {
      onNotify('Two-factor verified', 'Security check complete.', 'success');
      onEnterAdmin(email);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12" style={{ backgroundColor: 'var(--sp-bg)' }}>
      {/* Left Cinematic Artwork Split */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between p-10 overflow-hidden">
        <img
          src={ASSETS.authBastion}
          alt="SilentPanel obsidian mountain citadel"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,11,15,0.68) 0%, rgba(9,11,15,0.28) 45%, rgba(9,11,15,0.92) 100%)',
          }}
        />
        <div className="relative z-10 flex items-center justify-between">
          <BrandMark size={30} showWordmark />
        </div>

        <div className="relative z-10 max-w-xl">
          <h1
            className="font-display text-4xl xl:text-[42px] font-bold tracking-tight leading-[1.12] text-white"
            style={{ textWrap: 'balance' }}
          >
            Built for networks that demand zero compromise.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-slate-300 max-w-lg">
            One unified control plane for cluster nodes, port allocations, and Cloudflare routing — paired with an atmospheric Minecraft workspace players actually enjoy opening.
          </p>
          <div className="mt-8 flex items-center gap-6 text-[13px] text-slate-300/90 font-mono tabular-nums">
            <span>Frankfurt · Singapore · Ashburn</span>
            <span aria-hidden="true">·</span>
            <span>Paper · Purpur · NeoForge</span>
            <span aria-hidden="true">·</span>
            <span>7 Live Themes</span>
          </div>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-5 flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-14">
        <div className="flex items-center justify-between lg:justify-end">
          <div className="lg:hidden">
            <BrandMark size={26} showWordmark />
          </div>
          <span className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>
            Frontend UI Preview
          </span>
        </div>

        <div className="w-full max-w-sm mx-auto my-auto py-8 sp-enter">
          <div className="mb-7">
            <h2 className="font-display text-2xl font-bold tracking-tight" style={{ color: 'var(--sp-text)' }}>
              {mode === 'login' && 'Sign in to SilentPanel'}
              {mode === 'register' && 'Create an account'}
              {mode === 'reset' && 'Reset your password'}
              {mode === '2fa' && 'Two-factor verification'}
            </h2>
            <p className="text-[13px] mt-1.5" style={{ color: 'var(--sp-text-muted)' }}>
              {mode === 'login' && 'Access infrastructure administration or manage your Minecraft realms.'}
              {mode === 'register' &&
                (publicRegistrationEnabled
                  ? 'Register a player account to access assigned servers.'
                  : 'Public registration is currently closed by the administrator.')}
              {mode === 'reset' && 'Enter your email address to receive a recovery link.'}
              {mode === '2fa' && 'Enter the 6-digit code from your authenticator app.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {mode === 'register' && (
              <Input
                id="auth-username"
                label="Username"
                placeholder="AaravDev"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={!publicRegistrationEnabled}
              />
            )}

            {mode !== '2fa' && (
              <Input
                id="auth-email"
                label="Email address"
                type="email"
                placeholder="name@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={mode === 'register' && !publicRegistrationEnabled}
              />
            )}

            {(mode === 'login' || mode === 'register') && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="text-[13px] font-medium" style={{ color: 'var(--sp-text-muted)' }}>
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => setMode('reset')}
                      className="text-xs hover:underline"
                      style={{ color: 'var(--sp-accent)' }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={mode === 'register' && !publicRegistrationEnabled}
                    style={{
                      backgroundColor: 'var(--sp-bg-elevated)',
                      borderColor: 'var(--sp-border-strong)',
                      color: 'var(--sp-text)',
                    }}
                    className="w-full rounded-lg border px-3 py-2 pr-10 text-[13px] focus:outline-none focus:border-[var(--sp-accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1"
                    style={{ color: 'var(--sp-text-subtle)' }}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === '2fa' && (
              <Input
                id="auth-2fa"
                label="Authenticator code"
                placeholder="123 456"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                className="font-mono tracking-[0.25em] text-center text-base"
              />
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="w-full mt-2"
              disabled={mode === 'register' && !publicRegistrationEnabled}
            >
              {mode === 'login' && (
                <>
                  Sign in <ArrowRight className="w-4 h-4" />
                </>
              )}
              {mode === 'register' && 'Create account'}
              {mode === 'reset' && (
                <>
                  <Mail className="w-4 h-4" /> Send reset link
                </>
              )}
              {mode === '2fa' && (
                <>
                  <ShieldCheck className="w-4 h-4" /> Verify & continue
                </>
              )}
            </Button>
          </form>

          {/* Direct Workspace Preview Switchers */}
          {mode === 'login' && (
            <div className="mt-6 pt-6 border-t flex flex-col gap-2.5" style={{ borderColor: 'var(--sp-border)' }}>
              <span className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>
                Jump directly into an environment
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                <Button variant="secondary" size="sm" onClick={() => onEnterAdmin(email)}>
                  Admin Panel
                </Button>
                <Button variant="outline" size="sm" onClick={() => onEnterPlayer(email)}>
                  Player Console
                </Button>
              </div>
              <button
                type="button"
                onClick={() => setMode('2fa')}
                className="mt-1 inline-flex items-center justify-center gap-1.5 text-xs hover:underline"
                style={{ color: 'var(--sp-text-subtle)' }}
              >
                <KeyRound className="w-3.5 h-3.5" /> Preview two-factor challenge
              </button>
            </div>
          )}

          <div className="mt-7 text-center text-[13px]" style={{ color: 'var(--sp-text-muted)' }}>
            {mode === 'login' ? (
              <>
                Need a player account?{' '}
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className="font-medium hover:underline"
                  style={{ color: 'var(--sp-accent)' }}
                >
                  Register
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="font-medium hover:underline"
                style={{ color: 'var(--sp-accent)' }}
              >
                Back to sign in
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--sp-text-subtle)' }}>
          <span>SilentPanel Hosting UI</span>
          <span>Obsidian Design System</span>
        </div>
      </div>
    </div>
  );
}
