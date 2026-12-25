import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  LayoutDashboard,
  Network,
  Server,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { Brand } from '@/components/layout/Brand'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Avatar, Chip } from '@/components/ui/badges-reexport'
import { useAuth } from '@/store/AuthProvider'
import { useToast } from '@/store/ToastProvider'
import { emailIsValid } from '@/lib/utils'

const ADMIN_CAPABILITIES: { icon: ReactNode; title: string; description: string }[] = [
  { icon: <LayoutDashboard />, title: 'Overview', description: 'Fleet health, capacity and live telemetry' },
  { icon: <Server />, title: 'Servers', description: 'Provision, move and manage every server' },
  { icon: <Network />, title: 'Nodes', description: 'Add nodes, locations and enrollment' },
  { icon: <Users />, title: 'Users', description: 'Roles, ownership and account recovery' },
  { icon: <Settings />, title: 'Settings', description: 'Registration, defaults and infrastructure' },
]

export function AdminVerifyPage() {
  const { user, isAdmin, adminVerified, verifyAdmin } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [email, setEmail] = useState(user?.email ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!user) return <Navigate to="/auth" replace />
  if (!isAdmin) return <Navigate to="/dashboard" replace />
  if (adminVerified) return <Navigate to="/admin" replace />

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    const nextErrors: { email?: string; password?: string } = {}
    if (!email.trim()) nextErrors.email = 'Enter the administrator email.'
    else if (!emailIsValid(email)) nextErrors.email = 'That email address doesn’t look right.'
    if (!password) nextErrors.password = 'Enter the administrator password.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setSubmitting(true)
    setServerError(null)
    try {
      await verifyAdmin(email, password)
      toast.success('Admin access verified', 'You are now inside the admin workspace.')
      navigate('/admin', { replace: true })
    } catch (cause) {
      setServerError(cause instanceof Error ? cause.message : 'Verification failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }


  return (
    <div className="relative z-10 flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-4 px-5 py-5 sm:px-8 lg:px-10">
        <Link to="/dashboard" className="rounded-lg focus-visible:outline-offset-4" aria-label="SILENTPANEL dashboard">
          <Brand />
        </Link>
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Back to user dashboard
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-14 pt-2 sm:px-6">
        <div className="w-full max-w-[1000px]">
          <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
            <Chip tone="warm" icon={<ShieldCheck />}>
              Admin workspace
            </Chip>
            <Chip tone="default">Step 2 of 2 · Re-verify identity</Chip>
          </div>

          <div className="panel grid overflow-hidden lg:grid-cols-[1.08fr_0.92fr]">
            <div className="p-6 sm:p-8 lg:p-10">
              <div className="flex size-12 items-center justify-center rounded-2xl border border-warning/30 bg-warning/10 text-warning">
                <ShieldCheck className="size-6" aria-hidden="true" />
              </div>
              <p className="eyebrow mt-6 text-warning">Restricted area</p>
              <h1 className="mt-2 text-[1.8rem] font-semibold leading-tight tracking-[-0.035em] text-foreground">
                Verify admin access
              </h1>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                You’re signed in as{' '}
                <span className="font-medium text-foreground">{user.username}</span>. Enter the
                administrator email and password again to open the infrastructure control center.
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3.5 py-3">
                <Avatar name={user.username} tone="warning" className="size-9" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{user.username}</p>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                </div>
                <Chip tone="warm" className="shrink-0">
                  Administrator
                </Chip>
              </div>

              {serverError ? (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{serverError}</span>
                </div>
              ) : null}

              <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
                <Field label="Administrator email" htmlFor="admin-verify-email" error={errors.email} required>
                  <Input
                    id="admin-verify-email"
                    type="email"
                    name="email"
                    autoComplete="username"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value)
                      setServerError(null)
                      if (errors.email) setErrors((current) => ({ ...current, email: undefined }))
                    }}
                    placeholder="admin@silentpanel.gg"
                    invalid={Boolean(errors.email)}
                    disabled={submitting}
                    spellCheck={false}
                    autoCapitalize="none"
                  />
                </Field>
                <Field label="Password" htmlFor="admin-verify-password" error={errors.password} required>
                  <Input
                    id="admin-verify-password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value)
                      setServerError(null)
                      if (errors.password) setErrors((current) => ({ ...current, password: undefined }))
                    }}
                    placeholder="Re-enter your password"
                    invalid={Boolean(errors.password)}
                    disabled={submitting}
                    autoFocus
                    trailing={
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <EyeOff className="size-4" aria-hidden="true" />
                        ) : (
                          <Eye className="size-4" aria-hidden="true" />
                        )}
                      </button>
                    }
                  />
                </Field>

                <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                  <Button type="submit" variant="primary" size="lg" loading={submitting} className="flex-1">
                    {submitting ? 'Verifying…' : 'Verify admin access'}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    onClick={() => navigate('/dashboard')}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                </div>
              </form>


            </div>

            <aside className="relative hidden overflow-hidden border-l border-white/8 bg-[#070b0f] p-8 text-white lg:flex lg:flex-col lg:justify-between xl:p-10">
              <div
                className="pointer-events-none absolute -right-24 -top-24 size-[340px] rounded-full bg-warning/12 blur-[100px]"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute inset-0 opacity-[0.35]"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)',
                  backgroundSize: '44px 44px',
                  maskImage: 'radial-gradient(ellipse 90% 70% at 60% 20%, #000 10%, transparent 78%)',
                  WebkitMaskImage: 'radial-gradient(ellipse 90% 70% at 60% 20%, #000 10%, transparent 78%)',
                }}
                aria-hidden="true"
              />
              <div className="relative">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-warning/80">
                  Infrastructure control
                </p>
                <h2 className="mt-3 text-[1.55rem] font-semibold leading-tight tracking-[-0.03em]">
                  A separate workspace for the people who keep the lights on.
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-white/55">
                  Admin mode has its own navigation, its own settings and an amber signal so it is
                  always obvious which workspace you are in.
                </p>
                <ul className="mt-7 space-y-3">
                  {ADMIN_CAPABILITIES.map((item) => (
                    <li key={item.title} className="flex items-start gap-3">
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-warning/20 bg-warning/10 text-warning [&_svg]:size-4">
                        {item.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-white">{item.title}</span>
                        <span className="block text-xs leading-relaxed text-white/45">{item.description}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="relative mt-8 flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                <Check className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                <p className="text-xs leading-relaxed text-white/60">
                  You can return to your user dashboard at any time from the account menu. Admin
                  access locks again as soon as you leave.
                </p>
              </div>
            </aside>
          </div>
        </div>
      </main>
    </div>
  )
}
