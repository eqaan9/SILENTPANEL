import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Brand } from '@/components/layout/Brand'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Chip } from '@/components/ui/badges'
import { useData } from '@/store/DataProvider'
import { useAuth } from '@/store/AuthProvider'
import { useTheme } from '@/store/ThemeProvider'
import { useToast } from '@/store/ToastProvider'
import { cn, emailIsValid } from '@/lib/utils'

type AuthMode = 'register' | 'login'

interface FormValues {
  username: string
  email: string
  password: string
  confirm: string
}

type FieldName = keyof FormValues
type FormErrors = Partial<Record<FieldName, string>>

const EMPTY_VALUES: FormValues = { username: '', email: '', password: '', confirm: '' }

function validate(mode: AuthMode, values: FormValues): FormErrors {
  const errors: FormErrors = {}
  if (mode === 'register') {
    const username = values.username.trim()
    if (!username) errors.username = 'Choose a username.'
    else if (username.length < 3 || username.length > 20) errors.username = 'Use 3–20 characters.'
    else if (!/^[a-zA-Z0-9_]+$/.test(username)) errors.username = 'Letters, numbers and underscores only.'
  }
  if (!values.email.trim()) errors.email = 'Enter your email address.'
  else if (!emailIsValid(values.email)) errors.email = 'That email address doesn’t look right.'

  if (!values.password) errors.password = 'Enter your password.'
  else if (mode === 'register') {
    if (values.password.length < 8) errors.password = 'Use at least 8 characters.'
    else if (!/[A-Za-z]/.test(values.password) || !/\d/.test(values.password)) {
      errors.password = 'Include at least one letter and one number.'
    }
  }

  if (mode === 'register') {
    if (!values.confirm) errors.confirm = 'Confirm your password.'
    else if (values.confirm !== values.password) errors.confirm = 'Passwords don’t match.'
  }
  return errors
}

function PasswordToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
      aria-label={shown ? 'Hide password' : 'Show password'}
      title={shown ? 'Hide password' : 'Show password'}
    >
      {shown ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
    </button>
  )
}

export function AuthPage() {
  const { isAuthenticated, login, register } = useAuth()
  const { data } = useData()
  const { effectiveReducedMotion } = useTheme()
  const toast = useToast()
  const navigate = useNavigate()
  const formId = useId()

  const registrationOpen = data.settings.registrationEnabled
  const requireVerification = data.settings.requireEmailVerification

  const [mode, setMode] = useState<AuthMode>(() => (registrationOpen ? 'register' : 'login'))
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES)
  const [errors, setErrors] = useState<FormErrors>({})
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({})
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (isAuthenticated) return <Navigate to="/dashboard" replace />

  const setField = (field: FieldName, value: string) => {
    const nextValues = { ...values, [field]: value }
    setValues(nextValues)
    setServerError(null)
    if (touched[field] || serverError) {
      const nextErrors = validate(mode, nextValues)
      setErrors((current) => ({ ...current, [field]: nextErrors[field] }))
    }
    if (mode === 'register' && field === 'password' && touched.confirm) {
      const nextErrors = validate(mode, nextValues)
      setErrors((current) => ({ ...current, confirm: nextErrors.confirm }))
    }
  }

  const blurField = (field: FieldName) => {
    setTouched((current) => ({ ...current, [field]: true }))
    const nextErrors = validate(mode, values)
    setErrors((current) => ({ ...current, [field]: nextErrors[field] }))
  }

  const switchMode = (next: AuthMode, options: { keepEmail?: string; message?: string | null } = {}) => {
    if (next === mode && !options.message) return
    setMode(next)
    setValues({ ...EMPTY_VALUES, email: options.keepEmail ?? values.email })
    setErrors({})
    setTouched({})
    setServerError(null)
    setShowPassword(false)
    setNotice(options.message ?? null)
  }


  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    if (mode === 'register' && !registrationOpen) {
      setServerError('New registrations are currently closed by the administrator. Sign in with an existing account.')
      return
    }
    const nextErrors = validate(mode, values)
    setErrors(nextErrors)
    setTouched({ username: true, email: true, password: true, confirm: true })
    if (Object.keys(nextErrors).length > 0) return
    setSubmitting(true)
    setServerError(null)
    setNotice(null)
    try {
      if (mode === 'login') {
        const user = await login(values.email.trim(), values.password)
        toast.success(`Welcome back, ${user.username}`, 'You are signed in to SILENTPANEL.')
        navigate('/dashboard', { replace: true })
      } else {
        const user = await register({
          username: values.username.trim(),
          email: values.email.trim(),
          password: values.password,
        })
        toast.success('Account created', `Welcome, ${user.username}.`)
        navigate('/dashboard', { replace: true })
      }
    } catch (cause) {
      setServerError(cause instanceof Error ? cause.message : 'Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const motionProps = effectiveReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -6 },
        transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
      }

  return (
    <div className="relative z-10 min-h-dvh">
      <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.06fr)_minmax(0,0.94fr)]">
        {/* Visual panel */}
        <section className="auth-visual hidden flex-col justify-between p-10 lg:flex xl:p-14" aria-label="About SILENTPANEL">
          <div className="relative z-10 flex items-center justify-between">
            <Brand size="lg" tone="light" />
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-white/65 backdrop-blur-md">
              <span className="status-dot bg-primary" data-live="true" aria-hidden="true" />
              Hosting console
            </span>
          </div>

          <div className="relative z-10 my-8 max-w-[560px]">
            <p className="eyebrow">Built for people who run worlds</p>
            <h1 className="mt-4 text-balance text-[2.65rem] font-semibold leading-[1.04] tracking-[-0.04em] text-white xl:text-[3.1rem]">
              Every world,
              <br />
              <span className="text-primary">quietly</span> under control.
            </h1>
            <p className="mt-5 max-w-[470px] text-[15px] leading-relaxed text-white/60">
              Servers, nodes, backups and players — brought together in one calm surface that stays
              out of your way until you need it.
            </p>
          </div>

          <div className="relative z-10">
            <div className="relative overflow-hidden rounded-[26px] border border-white/10 bg-black/30 shadow-[0_40px_100px_-40px_rgba(0,0,0,0.9)]">
              <img
                src="/images/auth-hero.png"
                alt="A stack of glowing server racks shaped like a voxel fortress"
                className="auth-hero-image h-[300px] w-full object-cover xl:h-[340px]"
                width={1024}
                height={1024}
              />
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#05080b] via-transparent to-transparent"
                aria-hidden="true"
              />
              <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#070b0e]/70 px-4 py-3 backdrop-blur-xl">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <span className="status-dot" data-live="true" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">Emberfall SMP</p>
                    <p className="truncate font-mono text-[10px] uppercase tracking-[0.1em] text-white/45">
                      Paper 1.21.4 · Frankfurt
                    </p>
                  </div>
                </div>
                <div className="hidden shrink-0 items-center gap-4 sm:flex">
                  <div className="text-right">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-white/40">Players</p>
                    <p className="text-sm font-medium text-white">24 / 60</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-white/40">Uptime</p>
                    <p className="text-sm font-medium text-white">3d 2h</p>
                  </div>
                </div>
              </div>
            </div>

            <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2.5">
              {['Live node telemetry', 'One-click backups', 'Subuser permissions'].map((item) => (
                <li key={item} className="flex items-center gap-2 text-[13px] text-white/65">
                  <span className="flex size-4 items-center justify-center rounded-full bg-primary/15 text-primary">
                    <Check className="size-2.5" strokeWidth={3} aria-hidden="true" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Form panel */}
        <section className="relative flex min-h-dvh flex-col" aria-label="Authentication">
          <div className="flex items-center justify-between px-5 pt-6 sm:px-8 lg:justify-end lg:px-10">
            <div className="lg:hidden">
              <Brand />
            </div>
            <Chip tone="primary" icon={<Sparkles />}>
              Hosting panel
            </Chip>
          </div>

          <div className="flex flex-1 flex-col justify-center px-5 py-8 sm:px-8 lg:px-10 lg:py-6">
            <div className="mx-auto w-full max-w-[430px]">
              <div className="panel p-6 sm:p-8">
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="grid grid-cols-2 gap-1 rounded-[calc(var(--radius-control)+4px)] border border-border bg-muted/70 p-1"
                >
                  {(
                    [
                      { id: 'register', label: 'Create account' },
                      { id: 'login', label: 'Sign in' },
                    ] as const
                  ).map((tab) => {
                    const active = mode === tab.id
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        id={`auth-tab-${tab.id}`}
                        aria-selected={active}
                        aria-controls="auth-panel"
                        onClick={() => switchMode(tab.id)}
                        className={cn(
                          'h-9 rounded-[var(--radius-control)] text-[13px] font-medium transition-all duration-200',
                          active
                            ? 'bg-card text-foreground shadow-sm ring-1 ring-border-strong/70'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {tab.label}
                      </button>
                    )
                  })}
                </div>

                <div className="mt-7">
                  <h2 className="text-[1.6rem] font-semibold leading-tight tracking-[-0.03em] text-foreground">
                    {mode === 'register' ? 'Create your account' : 'Welcome back'}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {mode === 'register'
                      ? 'Start managing your worlds from one calm place. It takes less than a minute.'
                      : 'Sign in to pick up right where your worlds left off.'}
                  </p>
                </div>

                {notice ? (
                  <div
                    role="status"
                    className="mt-5 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-primary/25 bg-primary/10 px-3.5 py-3 text-[13px] leading-relaxed text-foreground"
                  >
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>{notice}</span>
                  </div>
                ) : null}

                {mode === 'register' && !registrationOpen ? (
                  <div
                    role="status"
                    className="mt-5 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-3.5 py-3 text-[13px] leading-relaxed text-warning"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>
                      New registrations are currently closed by the administrator. Sign in with an
                      existing account.
                    </span>
                  </div>
                ) : null}

                {mode === 'register' && requireVerification && registrationOpen ? (
                  <div
                    role="status"
                    className="mt-5 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-info/25 bg-info/8 px-3.5 py-3 text-[13px] leading-relaxed text-foreground"
                  >
                    <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
                    <span>
                      Email verification is required for new accounts. If the mail service is not configured, ask an administrator for help before signing in.
                    </span>
                  </div>
                ) : null}

                {serverError ? (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{serverError}</span>
                  </div>
                ) : null}

                <form onSubmit={handleSubmit} noValidate id="auth-panel" role="tabpanel" aria-labelledby={`auth-tab-${mode}`}>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={mode} {...motionProps} className="mt-6 space-y-4">
                      {mode === 'register' ? (
                        <Field
                          label="Username"
                          htmlFor={`${formId}-username`}
                          error={touched.username ? errors.username : undefined}
                          required
                        >
                          <Input
                            id={`${formId}-username`}
                            name="username"
                            autoComplete="username"
                            placeholder="e.g. Riven"
                            value={values.username}
                            onChange={(event) => setField('username', event.target.value)}
                            onBlur={() => blurField('username')}
                            invalid={Boolean(touched.username && errors.username)}
                            disabled={submitting}
                            spellCheck={false}
                            autoCapitalize="none"
                          />
                        </Field>
                      ) : null}

                      <Field
                        label="Email"
                        htmlFor={`${formId}-email`}
                        error={touched.email ? errors.email : undefined}
                        required
                      >
                        <Input
                          id={`${formId}-email`}
                          name="email"
                          type="email"
                          autoComplete="email"
                          placeholder="you@example.com"
                          value={values.email}
                          onChange={(event) => setField('email', event.target.value)}
                          onBlur={() => blurField('email')}
                          invalid={Boolean(touched.email && errors.email)}
                          disabled={submitting}
                          spellCheck={false}
                          autoCapitalize="none"
                        />
                      </Field>

                      <Field
                        label="Password"
                        htmlFor={`${formId}-password`}
                        error={touched.password ? errors.password : undefined}
                        hint={mode === 'register' ? 'At least 8 characters, with a letter and a number.' : undefined}
                        required
                      >
                        <Input
                          id={`${formId}-password`}
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                          placeholder={mode === 'register' ? 'Create a strong password' : 'Enter your password'}
                          value={values.password}
                          onChange={(event) => setField('password', event.target.value)}
                          onBlur={() => blurField('password')}
                          invalid={Boolean(touched.password && errors.password)}
                          disabled={submitting}
                          trailing={<PasswordToggle shown={showPassword} onToggle={() => setShowPassword((value) => !value)} />}
                        />
                      </Field>

                      {mode === 'register' ? (
                        <Field
                          label="Confirm password"
                          htmlFor={`${formId}-confirm`}
                          error={touched.confirm ? errors.confirm : undefined}
                          required
                        >
                          <Input
                            id={`${formId}-confirm`}
                            name="confirm"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            placeholder="Repeat your password"
                            value={values.confirm}
                            onChange={(event) => setField('confirm', event.target.value)}
                            onBlur={() => blurField('confirm')}
                            invalid={Boolean(touched.confirm && errors.confirm)}
                            disabled={submitting}
                          />
                        </Field>
                      ) : null}
                    </motion.div>
                  </AnimatePresence>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={submitting}
                    disabled={mode === 'register' && !registrationOpen}
                    className="mt-6 w-full"
                  >
                    {submitting
                      ? mode === 'login'
                        ? 'Signing in…'
                        : 'Creating account…'
                      : mode === 'login'
                        ? 'Sign in'
                        : 'Create account'}
                    {!submitting ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
                  </Button>
                </form>

                <p className="mt-4 text-center text-[12.5px] leading-relaxed text-muted-foreground">
                  {mode === 'register' ? (
                    <>
                      Already have an account?{' '}
                      <button
                        type="button"
                        className="font-medium text-primary underline-offset-4 hover:underline"
                        onClick={() => switchMode('login')}
                      >
                        Sign in instead
                      </button>
                    </>
                  ) : (
                    <>
                      New to SILENTPANEL?{' '}
                      <button
                        type="button"
                        className="font-medium text-primary underline-offset-4 hover:underline"
                        onClick={() => switchMode('register')}
                      >
                        Create an account
                      </button>
                    </>
                  )}
                </p>
              </div>

              <p className="mx-auto mt-5 max-w-[380px] text-center text-[11.5px] leading-relaxed text-muted-foreground">
                Accounts, servers and telemetry run on your SILENTPANEL backend. Need help?{' '}
                <a
                  href={`mailto:${data.settings.supportEmail}`}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  {data.settings.supportEmail}
                </a>
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

