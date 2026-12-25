import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  CalendarDays,
  Clock,
  LogOut,
  Palette,
  RotateCcw,
  Save,
  Server as ServerIcon,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Tabs } from '@/components/ui/tabs'
import { Avatar, Chip } from '@/components/ui/badges-reexport'
import { AppearancePanel } from '@/features/settings/AppearancePanel'
import { useAuth } from '@/store/AuthProvider'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { emailIsValid, formatDate, timeAgo } from '@/lib/utils'

type SettingsTab = 'profile' | 'appearance'

export function AccountSettingsPage() {
  const { user, logout } = useAuth()
  const { data, api } = useData()
  const toast = useToast()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const usernameId = useId()
  const emailId = useId()

  const activeTab: SettingsTab = searchParams.get('tab') === 'appearance' ? 'appearance' : 'profile'

  const [username, setUsername] = useState(user?.username ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [errors, setErrors] = useState<{ username?: string; email?: string; form?: string }>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setUsername(user?.username ?? '')
    setEmail(user?.email ?? '')
    setErrors({})
  }, [user?.id])

  const baseline = useMemo(
    () => ({ username: user?.username ?? '', email: user?.email ?? '' }),
    [user?.username, user?.email],
  )
  const dirty = username.trim() !== baseline.username || email.trim().toLowerCase() !== baseline.email

  if (!user) return null

  const myServers = data.servers.filter((server) => server.ownerId === user.id)

  const setTab = (next: string) => {
    const params = new URLSearchParams(searchParams)
    if (next === 'profile') params.delete('tab')
    else params.set('tab', next)
    setSearchParams(params, { replace: true })
  }

  const handleCancel = () => {
    setUsername(baseline.username)
    setEmail(baseline.email)
    setErrors({})
    if (dirty) toast.info('Changes discarded', 'Your profile form was reset.')
  }

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const nextErrors: typeof errors = {}
    const nextUsername = username.trim()
    const nextEmail = email.trim().toLowerCase()
    if (nextUsername.length < 3 || nextUsername.length > 20) nextErrors.username = 'Username must be 3–20 characters.'
    else if (!/^[a-zA-Z0-9_]+$/.test(nextUsername)) nextErrors.username = 'Use letters, numbers and underscores only.'
    if (!emailIsValid(nextEmail)) nextErrors.email = 'Enter a valid email address.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setSaving(true)
    try {
      const updated = await api.updateProfile({ username: nextUsername, email: nextEmail })
      setUsername(updated.username)
      setEmail(updated.email)
      toast.success('Profile updated', `You will now appear as ${updated.username}.`)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Your profile could not be saved.'
      setErrors({ form: message })
      toast.error('Could not update profile', message)
    } finally {
      setSaving(false)
    }
  }

  const handleSignOut = () => {
    logout()
    navigate('/auth')
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">Account</p>
        <h1 className="mt-2 text-[1.65rem] font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[2rem]">
          Account settings
        </h1>
        <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
          Manage how you appear across SILENTPANEL and tune how the console looks and moves for you.
        </p>
      </div>

      <Tabs
        ariaLabel="Account settings sections"
        variant="pill"
        value={activeTab}
        onChange={setTab}
        tabs={[
          { id: 'profile', label: 'Profile', icon: <UserRound /> },
          { id: 'appearance', label: 'Appearance', icon: <Palette /> },
        ]}
      />

      {activeTab === 'profile' ? (
        <div
          role="tabpanel"
          id="panel-profile"
          aria-labelledby="tab-profile"
          className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"
        >
          <form onSubmit={handleSave} noValidate className="panel min-w-0 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                <UserRound className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="section-title">Profile details</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Your username is shown in activity logs and the workspace. Your email is used to
                  sign in.
                </p>
              </div>
            </div>

            {errors.form ? (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{errors.form}</span>
              </div>
            ) : null}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Username" htmlFor={usernameId} error={errors.username} required>
                <Input
                  id={usernameId}
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value)
                    setErrors((current) => ({ ...current, username: undefined, form: undefined }))
                  }}
                  maxLength={20}
                  autoComplete="username"
                  invalid={Boolean(errors.username)}
                  disabled={saving}
                  spellCheck={false}
                />
              </Field>
              <Field label="Email address" htmlFor={emailId} error={errors.email} required>
                <Input
                  id={emailId}
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    setErrors((current) => ({ ...current, email: undefined, form: undefined }))
                  }}
                  autoComplete="email"
                  invalid={Boolean(errors.email)}
                  disabled={saving}
                  spellCheck={false}
                  autoCapitalize="none"
                />
              </Field>
            </div>

            <div className="mt-6 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
                <span
                  className={dirty ? 'status-dot bg-warning' : 'status-dot bg-success'}
                  data-live={dirty}
                  aria-hidden="true"
                />
                {dirty ? 'You have unsaved changes.' : 'Profile is up to date.'}
              </p>
              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" onClick={handleCancel} disabled={!dirty || saving}>
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={saving} disabled={!dirty}>
                  {!saving ? <Save className="size-3.5" aria-hidden="true" /> : null}
                  {saving ? 'Saving…' : 'Save profile'}
                </Button>
              </div>
            </div>
          </form>

          <aside className="min-w-0 space-y-5">
            <section className="panel p-5" aria-labelledby="account-summary-heading">
              <h2 id="account-summary-heading" className="mono-label text-[10px]">
                Account
              </h2>
              <div className="mt-4 flex items-center gap-3.5">
                <Avatar
                  name={user.username}
                  tone={user.role === 'admin' ? 'warning' : 'primary'}
                  className="size-12 rounded-2xl text-sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold tracking-tight text-foreground">{user.username}</p>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                </div>
              </div>
              <div className="mt-4">
                <Chip tone={user.role === 'admin' ? 'warm' : 'default'} icon={user.role === 'admin' ? <ShieldCheck /> : undefined}>
                  {user.role === 'admin' ? 'Administrator' : 'Standard member'}
                </Chip>
              </div>

              <dl className="mt-5 space-y-3.5 border-t border-border pt-4">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                    <CalendarDays className="size-3.5" aria-hidden="true" />
                    Member since
                  </dt>
                  <dd className="text-[13px] font-medium text-foreground">{formatDate(user.createdAt)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Clock className="size-3.5" aria-hidden="true" />
                    Last sign-in
                  </dt>
                  <dd className="text-[13px] font-medium text-foreground">
                    {user.lastLoginAt ? timeAgo(user.lastLoginAt) : 'This session'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                    <ServerIcon className="size-3.5" aria-hidden="true" />
                    Servers owned
                  </dt>
                  <dd className="text-[13px] font-medium text-foreground">{myServers.length}</dd>
                </div>
              </dl>

              <Button variant="outline" className="mt-5 w-full" onClick={handleSignOut}>
                <LogOut className="size-3.5" aria-hidden="true" />
                Sign out
              </Button>
            </section>

            <section className="panel p-5">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                  Your account is verified by the SILENTPANEL backend. Profile changes are saved to the database.
                  Need help?{' '}
                  <a href={`mailto:${data.settings.supportEmail || 'support@example.com'}`} className="font-medium text-primary underline-offset-4 hover:underline">
                    {data.settings.supportEmail || 'Contact your administrator'}
                  </a>.
                </p>
              </div>
            </section>
          </aside>
        </div>
      ) : (
        <div role="tabpanel" id="panel-appearance" aria-labelledby="tab-appearance">
          <AppearancePanel />
        </div>
      )}
    </div>
  )
}
