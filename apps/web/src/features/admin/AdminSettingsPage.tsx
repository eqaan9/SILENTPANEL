import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Info,
  Mail,
  Moon,
  Network,
  Palette,
  Plug,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sun,
  UserPlus,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { Segmented } from '@/components/ui/helpers'
import { Switch } from '@/components/ui/switch'
import { Tabs } from '@/components/ui/tabs'
import { Chip } from '@/components/ui/badges-reexport'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { THEME_PRESETS, useTheme } from '@/store/ThemeProvider'
import { ACCENT_OPTIONS } from '@/types'
import type {
  AccentColor,
  AppearanceMode,
  PanelData,
  PanelSettings,
  ThemePreset,
} from '@/types'
import { cn, emailIsValid } from '@/lib/utils'

type SettingsGroup = 'general' | 'registration' | 'appearance' | 'infrastructure' | 'integrations'

const GROUP_IDS: SettingsGroup[] = ['general', 'registration', 'appearance', 'infrastructure', 'integrations']

const GROUP_META: Record<SettingsGroup, { label: string; icon: ReactNode }> = {
  general: { label: 'General', icon: <SlidersHorizontal /> },
  registration: { label: 'Registration', icon: <UserPlus /> },
  appearance: { label: 'Appearance defaults', icon: <Palette /> },
  infrastructure: { label: 'Infrastructure', icon: <Network /> },
  integrations: { label: 'Integrations', icon: <Plug /> },
}

function HelpPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside className="panel p-5">
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/50 text-primary">
          <Info className="size-4" aria-hidden="true" />
        </span>
        <h3 className="section-title">{title}</h3>
      </div>
      <div className="mt-3 space-y-2.5 text-[11.5px] leading-relaxed text-muted-foreground">{children}</div>
    </aside>
  )
}

function SaveBar({
  dirty,
  saving,
  onCancel,
  label = 'Save changes',
}: {
  dirty: boolean
  saving: boolean
  onCancel: () => void
  label?: string
}) {
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
        <span className={dirty ? 'status-dot bg-warning' : 'status-dot bg-success'} data-live={dirty} aria-hidden="true" />
        {dirty ? 'You have unsaved changes.' : 'All changes are saved.'}
      </p>
      <div className="flex items-center gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={!dirty || saving}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={saving} disabled={!dirty}>
          {!saving ? <Save className="size-3.5" aria-hidden="true" /> : null}
          {saving ? 'Saving…' : label}
        </Button>
      </div>
    </div>
  )
}

function ErrorBanner({ message }: { message?: string }) {
  if (!message) return null
  return (
    <div
      role="alert"
      className="mb-5 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ general */

function GeneralGroup({ settings }: { settings: PanelSettings }) {
  const { api } = useData()
  const toast = useToast()
  const nameId = useId()
  const emailId = useId()

  const [panelName, setPanelName] = useState(settings.panelName)
  const [supportEmail, setSupportEmail] = useState(settings.supportEmail)
  const [errors, setErrors] = useState<{ panelName?: string; supportEmail?: string; form?: string }>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setPanelName(settings.panelName)
    setSupportEmail(settings.supportEmail)
  }, [settings.panelName, settings.supportEmail])

  const dirty = panelName.trim() !== settings.panelName || supportEmail.trim() !== settings.supportEmail

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const next: typeof errors = {}
    const name = panelName.trim()
    if (name.length < 3 || name.length > 24) next.panelName = 'Panel name must be 3–24 characters.'
    else if (!/^[A-Za-z0-9 ]+$/.test(name)) next.panelName = 'Use letters, numbers and spaces only.'
    if (!emailIsValid(supportEmail.trim())) next.supportEmail = 'Enter a valid support email address.'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setSaving(true)
    try {
      await api.updateSettings({ panelName: name, supportEmail: supportEmail.trim().toLowerCase() })
      setErrors({})
      toast.success('General settings saved', 'The panel name and support email were updated.')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Settings could not be saved.'
      setErrors({ form: message })
    } finally {
      setSaving(false)
    }
  }

  const reset = () => {
    setPanelName(settings.panelName)
    setSupportEmail(settings.supportEmail)
    setErrors({})
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <form onSubmit={handleSubmit} noValidate className="panel min-w-0 p-5 sm:p-6">
        <h2 className="section-title">General</h2>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          How this panel introduces itself. The panel name updates the wordmark and browser title
          immediately across the workspace.
        </p>
        <div className="mt-5">
          <ErrorBanner message={errors.form} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Panel display name"
              htmlFor={nameId}
              error={errors.panelName}
              hint="3–24 letters, numbers or spaces. Shown in the wordmark and browser tab."
              required
            >
              <Input
                id={nameId}
                value={panelName}
                onChange={(event) => {
                  setPanelName(event.target.value)
                  setErrors((current) => ({ ...current, panelName: undefined, form: undefined }))
                }}
                maxLength={24}
                invalid={Boolean(errors.panelName)}
                disabled={saving}
              />
            </Field>
            <Field
              label="Support email"
              htmlFor={emailId}
              error={errors.supportEmail}
              hint="Shown to signed-in users in Account settings when they need help."
              required
            >
              <Input
                id={emailId}
                type="email"
                value={supportEmail}
                onChange={(event) => {
                  setSupportEmail(event.target.value)
                  setErrors((current) => ({ ...current, supportEmail: undefined, form: undefined }))
                }}
                invalid={Boolean(errors.supportEmail)}
                disabled={saving}
                leadingIcon={<Mail />}
                spellCheck={false}
                autoCapitalize="none"
              />
            </Field>
          </div>
        </div>
        <div className="mt-6">
          <SaveBar dirty={dirty} saving={saving} onCancel={reset} />
        </div>
      </form>

      <div className="space-y-5">
        <HelpPanel title="Where this appears">
          <ul className="space-y-2">
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              The panel name is used for the wordmark in the sidebar, authentication screen and browser
              title.
            </li>
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              The support email is shown in each user’s Account settings.
            </li>
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              Existing servers, nodes and users are not renamed.
            </li>
          </ul>
        </HelpPanel>
        <div className="panel p-5">
          <p className="mono-label text-[10px]">Current identity</p>
          <p className="mt-2 text-[15px] font-semibold tracking-[0.12em] text-foreground">{settings.panelName.toUpperCase()}</p>
          <p className="mt-1 text-xs text-muted-foreground">{settings.supportEmail}</p>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------- registration */

function RegistrationGroup({ settings }: { settings: PanelSettings }) {
  const { api } = useData()
  const toast = useToast()
  const [registrationEnabled, setRegistrationEnabled] = useState(settings.registrationEnabled)
  const [requireEmailVerification, setRequireEmailVerification] = useState(settings.requireEmailVerification)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | undefined>()

  useEffect(() => {
    setRegistrationEnabled(settings.registrationEnabled)
    setRequireEmailVerification(settings.requireEmailVerification)
  }, [settings.registrationEnabled, settings.requireEmailVerification])

  const dirty =
    registrationEnabled !== settings.registrationEnabled ||
    requireEmailVerification !== settings.requireEmailVerification

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError(undefined)
    try {
      await api.updateSettings({ registrationEnabled, requireEmailVerification })
      toast.success('Registration settings saved', 'The authentication screen reflects the change immediately.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Settings could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const reset = () => {
    setRegistrationEnabled(settings.registrationEnabled)
    setRequireEmailVerification(settings.requireEmailVerification)
    setError(undefined)
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <form onSubmit={handleSubmit} noValidate className="panel min-w-0 p-5 sm:p-6">
        <h2 className="section-title">Registration</h2>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          Control whether new people can create an account from the authentication screen.
        </p>
        <div className="mt-5">
          <ErrorBanner message={error} />
          <div className="divide-y divide-border">
            <div className="pb-4">
              <Switch
                checked={registrationEnabled}
                onCheckedChange={setRegistrationEnabled}
                label="Allow new registrations"
                description="When off, the Create account tab explains that sign-ups are closed and the backend rejects new registrations. Existing users can still sign in."
                disabled={saving}
              />
            </div>
            <div className="py-4">
              <Switch
                checked={requireEmailVerification}
                onCheckedChange={setRequireEmailVerification}
                label="Require email verification"
                description={
                  settings.emailProviderEnabled
                    ? 'When on, the registration form notes that email verification is required. Configure an email provider before relying on verification.'
                    : 'When on, the registration form notes that verification would be required — but email delivery is currently disabled in Integrations.'
                }
                disabled={saving}
              />
            </div>
            <div className="pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3.5 py-3 text-xs">
                <span className="text-muted-foreground">New accounts are created with the</span>
                <Chip tone="default">Member · user dashboard only</Chip>
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                Self-registration never grants administrator access. Promote a member from the Users page
                if they need the admin workspace.
              </p>
            </div>
          </div>
        </div>
        <div className="mt-6">
          <SaveBar dirty={dirty} saving={saving} onCancel={reset} />
        </div>
      </form>

      <div className="space-y-5">
        <HelpPanel title="How registration settings apply">
          <ul className="space-y-2">
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              With registrations off, the Create account tab on the sign-in screen shows a closed notice
              and submitting is disabled.
            </li>
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              With verification on, a note appears under the registration form. Email delivery requires a configured mail provider on the backend.
            </li>
          </ul>
        </HelpPanel>
        <div className="panel p-5">
          <p className="mono-label text-[10px]">Registration status</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Chip tone={settings.registrationEnabled ? 'success' : 'danger'}>
              {settings.registrationEnabled ? 'Sign-ups open' : 'Sign-ups closed'}
            </Chip>
            <Chip tone={settings.requireEmailVerification ? 'warning' : 'default'}>
              {settings.requireEmailVerification ? 'Verification required' : 'No verification'}
            </Chip>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------- appearance defaults */

const PRESET_SWATCH: Record<ThemePreset, string> = {
  silent: 'linear-gradient(135deg, #0c1318, #18242c)',
  prism: 'radial-gradient(circle at 25% 20%, rgba(45,226,196,0.55), transparent 60%), radial-gradient(circle at 85% 90%, rgba(255,180,90,0.4), transparent 55%), #0a1520',
  nexus: 'repeating-linear-gradient(0deg, rgba(45,226,196,0.14) 0 1px, transparent 1px 8px), repeating-linear-gradient(90deg, rgba(45,226,196,0.14) 0 1px, transparent 1px 8px), #070c10',
}

function AppearanceDefaultsGroup({ settings }: { settings: PanelSettings }) {
  const { api } = useData()
  const { updatePreferences } = useTheme()
  const toast = useToast()
  const [theme, setTheme] = useState<ThemePreset>(settings.defaultTheme)
  const [accent, setAccent] = useState<AccentColor>(settings.defaultAccent)
  const [mode, setMode] = useState<AppearanceMode>(settings.defaultMode)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | undefined>()

  useEffect(() => {
    setTheme(settings.defaultTheme)
    setAccent(settings.defaultAccent)
    setMode(settings.defaultMode)
  }, [settings.defaultTheme, settings.defaultAccent, settings.defaultMode])

  const dirty =
    theme !== settings.defaultTheme || accent !== settings.defaultAccent || mode !== settings.defaultMode

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError(undefined)
    try {
      await api.updateSettings({ defaultTheme: theme, defaultAccent: accent, defaultMode: mode })
      toast.success('Appearance defaults saved', 'New workspaces and “Reset to default” now use these values.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Settings could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const reset = () => {
    setTheme(settings.defaultTheme)
    setAccent(settings.defaultAccent)
    setMode(settings.defaultMode)
    setError(undefined)
  }

  const applyToWorkspace = () => {
    const preset = THEME_PRESETS.find((item) => item.id === theme)
    updatePreferences({ theme, accent, mode, particles: preset?.particles ?? false })
    toast.success('Applied to your workspace', 'Your current appearance now matches these defaults.')
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <form onSubmit={handleSubmit} noValidate className="panel min-w-0 p-5 sm:p-6">
        <h2 className="section-title">Appearance defaults</h2>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          The starting theme for people who have not personalised their workspace, and the target for
          “Reset to default” in Account settings → Appearance.
        </p>
        <div className="mt-5">
          <ErrorBanner message={error} />

          <fieldset>
            <legend className="field-label">Default theme preset</legend>
            <div className="mt-2 grid gap-2.5 md:grid-cols-3">
              {THEME_PRESETS.map((preset) => {
                const active = theme === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTheme(preset.id)}
                    className={cn(
                      'rounded-[var(--radius-control)] border p-3 text-left transition-all',
                      active
                        ? 'border-primary bg-primary/6 shadow-[0_0_0_1px_var(--primary)]'
                        : 'border-border bg-secondary/20 hover:border-border-strong hover:bg-secondary/40',
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span
                        className="h-9 flex-1 rounded-lg border border-white/10"
                        style={{ background: PRESET_SWATCH[preset.id] }}
                        aria-hidden="true"
                      />
                      <span
                        className={cn(
                          'flex size-4 shrink-0 items-center justify-center rounded-full border',
                          active ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong',
                        )}
                        aria-hidden="true"
                      >
                        {active ? <Check className="size-2.5" strokeWidth={3} /> : null}
                      </span>
                    </span>
                    <span className="mt-2.5 flex items-baseline gap-2">
                      <span className="text-[12px] font-semibold tracking-[0.1em] text-foreground">{preset.name}</span>
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-primary">{preset.tagline}</span>
                    </span>
                    <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">{preset.description}</span>
                  </button>
                )
              })}
            </div>
          </fieldset>

          <div className="mt-5">
            <p className="field-label" id="default-accent-label">
              Default accent colour
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2" role="radiogroup" aria-labelledby="default-accent-label">
              {ACCENT_OPTIONS.map((option) => {
                const active = accent === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={`${option.label} accent`}
                    onClick={() => setAccent(option.id)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-xs font-medium transition-all',
                      active
                        ? 'border-primary/50 bg-primary/10 text-foreground'
                        : 'border-border bg-secondary/30 text-muted-foreground hover:border-border-strong hover:text-foreground',
                    )}
                  >
                    <span
                      className="flex size-6 items-center justify-center rounded-full"
                      style={{ background: option.swatch }}
                    >
                      {active ? <Check className="size-3 text-[#06110f]" strokeWidth={3} aria-hidden="true" /> : null}
                    </span>
                    {option.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-5 max-w-sm">
            <p className="field-label" id="default-mode-label">
              Default appearance
            </p>
            <Segmented<AppearanceMode>
              ariaLabel="Default appearance mode"
              value={mode}
              onChange={setMode}
              fullWidth
              className="mt-1.5"
              options={[
                { value: 'dark', label: 'Dark', icon: <Moon /> },
                { value: 'light', label: 'Light', icon: <Sun /> },
              ]}
            />
          </div>
        </div>
        <div className="mt-6">
          <SaveBar dirty={dirty} saving={saving} onCancel={reset} />
        </div>
      </form>

      <div className="space-y-5">
        <HelpPanel title="How defaults work">
          <ul className="space-y-2">
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              These values seed new workspaces that have never saved appearance preferences.
            </li>
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              “Reset to default” in a user’s Appearance settings returns to these values.
            </li>
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              Each person’s saved appearance choices always win over the panel defaults.
            </li>
          </ul>
        </HelpPanel>
        <div className="panel p-5">
          <p className="mono-label text-[10px]">Default preview</p>
          <div className="mt-3 flex items-center gap-3">
            <span
              className="size-11 shrink-0 rounded-xl border border-border"
              style={{ background: PRESET_SWATCH[theme] }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-foreground">
                {THEME_PRESETS.find((item) => item.id === theme)?.name} · {ACCENT_OPTIONS.find((item) => item.id === accent)?.label}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{mode === 'dark' ? 'Dark canvas' : 'Light canvas'}</p>
            </div>
          </div>
          <Button variant="secondary" size="sm" className="mt-4 w-full" onClick={applyToWorkspace}>
            Apply these to my workspace
          </Button>
          <p className="mt-2 text-center text-[10.5px] leading-relaxed text-muted-foreground">
            Changes your current appearance immediately.
          </p>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------- infrastructure */

function InfrastructureGroup({ settings }: { settings: PanelSettings }) {
  const { api } = useData()
  const toast = useToast()
  const modeLabelId = useId()
  const heartbeatId = useId()
  const timeoutId = useId()

  const [defaultConnectionMode, setDefaultConnectionMode] = useState(settings.defaultConnectionMode)
  const [heartbeat, setHeartbeat] = useState(String(settings.heartbeatIntervalSec))
  const [timeout, setTimeoutValue] = useState(String(settings.enrollmentTimeoutMin))
  const [errors, setErrors] = useState<{ heartbeat?: string; timeout?: string; form?: string }>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setDefaultConnectionMode(settings.defaultConnectionMode)
    setHeartbeat(String(settings.heartbeatIntervalSec))
    setTimeoutValue(String(settings.enrollmentTimeoutMin))
  }, [settings.defaultConnectionMode, settings.heartbeatIntervalSec, settings.enrollmentTimeoutMin])

  const dirty =
    defaultConnectionMode !== settings.defaultConnectionMode ||
    heartbeat !== String(settings.heartbeatIntervalSec) ||
    timeout !== String(settings.enrollmentTimeoutMin)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const next: typeof errors = {}
    const heartbeatValue = Number(heartbeat)
    if (!Number.isInteger(heartbeatValue) || heartbeatValue < 5 || heartbeatValue > 120) {
      next.heartbeat = 'Heartbeat interval must be a whole number between 5 and 120 seconds.'
    }
    const timeoutValue = Number(timeout)
    if (!Number.isInteger(timeoutValue) || timeoutValue < 5 || timeoutValue > 120) {
      next.timeout = 'Enrollment timeout must be a whole number between 5 and 120 minutes.'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setSaving(true)
    try {
      await api.updateSettings({
        defaultConnectionMode,
        heartbeatIntervalSec: heartbeatValue,
        enrollmentTimeoutMin: timeoutValue,
      })
      setErrors({})
      toast.success('Infrastructure settings saved', 'New node wizards and monitoring labels now use these values.')
    } catch (cause) {
      setErrors({ form: cause instanceof Error ? cause.message : 'Settings could not be saved.' })
    } finally {
      setSaving(false)
    }
  }

  const reset = () => {
    setDefaultConnectionMode(settings.defaultConnectionMode)
    setHeartbeat(String(settings.heartbeatIntervalSec))
    setTimeoutValue(String(settings.enrollmentTimeoutMin))
    setErrors({})
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <form onSubmit={handleSubmit} noValidate className="panel min-w-0 p-5 sm:p-6">
        <h2 className="section-title">Infrastructure</h2>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          Defaults used by the node wizard and the heartbeat labels in monitoring. No real network
          connections are stored as panel settings on the backend.
        </p>
        <div className="mt-5">
          <ErrorBanner message={errors.form} />

          <div>
            <p className="field-label" id={modeLabelId}>
              Default connection mode for new nodes
            </p>
            <Segmented
              ariaLabel="Default connection mode for new nodes"
              value={defaultConnectionMode}
              onChange={setDefaultConnectionMode}
              fullWidth
              className="mt-1.5 max-w-md"
              options={[
                { value: 'outbound', label: 'Outbound-only' },
                { value: 'direct', label: 'Direct connection' },
              ]}
            />
            <p className="field-hint">
              {defaultConnectionMode === 'outbound'
                ? 'The Add Node wizard preselects Outbound-only — no public IP or inbound port is needed.'
                : 'The Add Node wizard preselects Direct connection, which asks for a reachable hostname.'}
            </p>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field
              label="Heartbeat interval"
              htmlFor={heartbeatId}
              error={errors.heartbeat}
              hint="Seconds between expected agent heartbeats. Shown on each node’s monitoring tab."
              required
            >
              <Input
                id={heartbeatId}
                type="number"
                min={5}
                max={120}
                step={1}
                value={heartbeat}
                onChange={(event) => {
                  setHeartbeat(event.target.value)
                  setErrors((current) => ({ ...current, heartbeat: undefined, form: undefined }))
                }}
                invalid={Boolean(errors.heartbeat)}
                disabled={saving}
                trailing={<span className="pr-1 text-[11px] text-muted-foreground">sec</span>}
                className="pr-12"
              />
            </Field>
            <Field
              label="Enrollment timeout"
              htmlFor={timeoutId}
              error={errors.timeout}
              hint="How long a one-time enrollment token stays valid in production. Shown in enrollment instructions."
              required
            >
              <Input
                id={timeoutId}
                type="number"
                min={5}
                max={120}
                step={1}
                value={timeout}
                onChange={(event) => {
                  setTimeoutValue(event.target.value)
                  setErrors((current) => ({ ...current, timeout: undefined, form: undefined }))
                }}
                invalid={Boolean(errors.timeout)}
                disabled={saving}
                trailing={<span className="pr-1 text-[11px] text-muted-foreground">min</span>}
                className="pr-12"
              />
            </Field>
          </div>

          <div className="mt-5 rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted-foreground">
            The heartbeat interval is sent to node agents; the monitor records samples at the interval reported by each node.
          </div>
        </div>
        <div className="mt-6">
          <SaveBar dirty={dirty} saving={saving} onCancel={reset} />
        </div>
      </form>

      <div className="space-y-5">
        <HelpPanel title="Where these values are used">
          <ul className="space-y-2">
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              Default connection mode preselects the matching option in the Add Node wizard.
            </li>
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              Heartbeat interval is displayed as the expected interval on each node’s Monitoring tab.
            </li>
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              Enrollment timeout appears in node enrollment instructions and the Add Node wizard.
            </li>
          </ul>
        </HelpPanel>
        <div className="panel p-5">
          <p className="mono-label text-[10px]">Active defaults</p>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Connection mode</dt>
              <dd className="font-medium text-foreground">{settings.defaultConnectionMode === 'outbound' ? 'Outbound-only' : 'Direct'}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Heartbeat interval</dt>
              <dd className="font-mono text-foreground">{settings.heartbeatIntervalSec}s</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Enrollment timeout</dt>
              <dd className="font-mono text-foreground">{settings.enrollmentTimeoutMin} min</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------- integrations */

function IntegrationsGroup({ settings }: { settings: PanelSettings }) {
  const { api } = useData()
  const toast = useToast()
  const bannerId = useId()

  const [maintenanceEnabled, setMaintenanceEnabled] = useState(settings.maintenanceBannerEnabled)
  const [maintenanceText, setMaintenanceText] = useState(settings.maintenanceBannerText)
  const [discordEnabled, setDiscordEnabled] = useState(settings.discordAlertsEnabled)
  const [emailEnabled, setEmailEnabled] = useState(settings.emailProviderEnabled)
  const [errors, setErrors] = useState<{ banner?: string; form?: string }>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setMaintenanceEnabled(settings.maintenanceBannerEnabled)
    setMaintenanceText(settings.maintenanceBannerText)
    setDiscordEnabled(settings.discordAlertsEnabled)
    setEmailEnabled(settings.emailProviderEnabled)
  }, [
    settings.maintenanceBannerEnabled,
    settings.maintenanceBannerText,
    settings.discordAlertsEnabled,
    settings.emailProviderEnabled,
  ])

  const dirty =
    maintenanceEnabled !== settings.maintenanceBannerEnabled ||
    maintenanceText !== settings.maintenanceBannerText ||
    discordEnabled !== settings.discordAlertsEnabled ||
    emailEnabled !== settings.emailProviderEnabled

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const next: typeof errors = {}
    if (maintenanceEnabled && maintenanceText.trim().length < 10) {
      next.banner = 'Write a maintenance message of at least 10 characters, or turn the banner off.'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setSaving(true)
    try {
      await api.updateSettings({
        maintenanceBannerEnabled: maintenanceEnabled,
        maintenanceBannerText: maintenanceText.trim(),
        discordAlertsEnabled: discordEnabled,
        emailProviderEnabled: emailEnabled,
      })
      setErrors({})
      toast.success('Integration settings saved', 'The settings were saved on the backend.')
    } catch (cause) {
      setErrors({ form: cause instanceof Error ? cause.message : 'Settings could not be saved.' })
    } finally {
      setSaving(false)
    }
  }

  const reset = () => {
    setMaintenanceEnabled(settings.maintenanceBannerEnabled)
    setMaintenanceText(settings.maintenanceBannerText)
    setDiscordEnabled(settings.discordAlertsEnabled)
    setEmailEnabled(settings.emailProviderEnabled)
    setErrors({})
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <form onSubmit={handleSubmit} noValidate className="panel min-w-0 p-5 sm:p-6">
          <h2 className="section-title">Integrations</h2>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          Switches for optional panel integrations. They update real stored settings and visible status indicators.
        </p>
        <ErrorBanner message={errors.form} />

          <div className="space-y-3">
            <div className="rounded-[var(--radius-card)] border border-border bg-secondary/20 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-foreground">Maintenance banner</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Shows a notice at the top of every page in both the user and admin workspaces.
                  </p>
                </div>
                <Switch
                  checked={maintenanceEnabled}
                  onCheckedChange={setMaintenanceEnabled}
                  ariaLabel="Enable maintenance banner"
                  disabled={saving}
                />
              </div>
              <div className="mt-3">
                <Field label="Banner message" htmlFor={bannerId} error={errors.banner}>
                  <Textarea
                    id={bannerId}
                    value={maintenanceText}
                    onChange={(event) => {
                      setMaintenanceText(event.target.value)
                      setErrors((current) => ({ ...current, banner: undefined, form: undefined }))
                    }}
                    rows={2}
                    maxLength={220}
                    disabled={saving || !maintenanceEnabled}
                    placeholder="e.g. Scheduled maintenance tonight from 02:00 to 03:00 UTC."
                    invalid={Boolean(errors.banner)}
                  />
                </Field>
                <div className="mt-2 overflow-hidden rounded-[var(--radius-control)] border border-warning/25 bg-warning/8 px-3 py-2 text-[11.5px] leading-relaxed text-warning">
                  <span className="font-semibold">Preview:</span>{' '}
                  <span className="text-warning/85">{maintenanceText.trim() || 'Your maintenance message will appear here.'}</span>
                </div>
              </div>
            </div>

            <div className="rounded-[var(--radius-card)] border border-border bg-secondary/20 p-4">
              <Switch
                checked={discordEnabled}
                onCheckedChange={setDiscordEnabled}
                label="Discord alert relay"
                description="Stores the alert preference and shows its state on the admin overview. A webhook sender must be configured on the backend."
                disabled={saving}
              />
            </div>

            <div className="rounded-[var(--radius-card)] border border-border bg-secondary/20 p-4">
              <Switch
                checked={emailEnabled}
                onCheckedChange={setEmailEnabled}
                label="Transactional email provider"
                description="Stores the email provider preference and informs the registration flow. SMTP credentials are configured on the backend."
                disabled={saving}
              />
            </div>
          </div>
        <div className="mt-6">
          <SaveBar dirty={dirty} saving={saving} onCancel={reset} />
        </div>
      </form>

      <div className="space-y-5">
        <HelpPanel title="Integration status">
          <ul className="space-y-2">
            <li className="flex items-start gap-2">
              <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', settings.maintenanceBannerEnabled ? 'bg-warning' : 'bg-muted-foreground')} aria-hidden="true" />
              Maintenance banner: {settings.maintenanceBannerEnabled ? 'visible in both workspaces' : 'hidden'}
            </li>
            <li className="flex items-start gap-2">
              <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', settings.discordAlertsEnabled ? 'bg-success' : 'bg-muted-foreground')} aria-hidden="true" />
              Discord alerts: {settings.discordAlertsEnabled ? 'enabled (preference)' : 'off'}
            </li>
            <li className="flex items-start gap-2">
              <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', settings.emailProviderEnabled ? 'bg-success' : 'bg-muted-foreground')} aria-hidden="true" />
              Email provider: {settings.emailProviderEnabled ? 'enabled (preference)' : 'disabled'}
            </li>
          </ul>
        </HelpPanel>
        <div className="panel p-5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
            <p className="text-[11.5px] leading-relaxed text-muted-foreground">
              Real webhooks, SMTP credentials and API keys are configured on the backend, not stored in panel settings.
            </p>
          </div>
        </div>
      </div>
      </div>
      <AiByokCard />
      <CloudflareDnsCard />
    </div>
  )
}

/* ------------------------------------------------------------------ AI BYOK */

function AiByokCard() {
  const { api } = useData()
  const toast = useToast()
  const [configured, setConfigured] = useState(false)
  const [provider, setProvider] = useState('openai')
  const [model, setModel] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [safetyMode, setSafetyMode] = useState('read-only')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | undefined>()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const c: any = await (api as any).aiConfig?.() ?? await fetch('/api/v1/ai/config', { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }).then((r) => r.json())
        if (cancelled) return
        setConfigured(Boolean(c?.configured))
        if (c?.provider) setProvider(c.provider)
        if (c?.model) setModel(c.model)
        if (c?.baseUrl) setBaseUrl(c.baseUrl)
        if (c?.safetyMode) setSafetyMode(c.safetyMode)
      } catch {}
    })()
    return () => { cancelled = true }
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setError(undefined)
    try {
      await fetch('/api/v1/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
        body: JSON.stringify({ provider, model, baseUrl, apiKey, safetyMode }),
      })
      setConfigured(true)
      setApiKey('')
      toast.success('AI settings saved', 'Your API key is stored encrypted.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save AI settings.')
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = async () => {
    setSaving(true)
    try {
      await fetch('/api/v1/ai/config', { method: 'DELETE', headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } })
      setConfigured(false)
      setApiKey('')
      toast.success('AI key removed', 'The panel will fall back to server env keys.')
    } catch {}
    finally { setSaving(false) }
  }

  return (
    <div className="panel p-5 sm:p-6">
      <h2 className="section-title">AI assistant (BYOK)</h2>
      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
        Store your own API key for the panel assistant. Keys are encrypted at rest.
      </p>
      <ErrorBanner message={error} />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Provider">
          <Select value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="openai">OpenAI</option>
            <option value="openai-compatible">OpenAI-compatible</option>
            <option value="gemini">Gemini</option>
            <option value="openrouter">OpenRouter</option>
            <option value="ollama">Ollama</option>
          </Select>
        </Field>
        <Field label="Model">
          <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="gpt-4o-mini" />
        </Field>
        <Field label="Base URL (optional)">
          <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1" />
        </Field>
        <Field label="Safety mode">
          <Select value={safetyMode} onChange={(e) => setSafetyMode(e.target.value)}>
            <option value="read-only">Read-only</option>
            <option value="tools">Tools enabled</option>
          </Select>
        </Field>
        <Field label="API key">
          <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={configured ? '•••• (stored)' : 'Paste key'} />
        </Field>
      </div>
      <div className="mt-4 flex items-center gap-2">
        <Button variant="primary" onClick={handleSave} loading={saving} disabled={saving}>
          {saving ? 'Saving…' : 'Save AI key'}
        </Button>
        {configured ? (
          <Button variant="secondary" onClick={handleRemove} disabled={saving}>Remove key</Button>
        ) : null}
      </div>
    </div>
  )
}

/* ----------------------------------------------------------- Cloudflare DNS */

function CloudflareDnsCard() {
  const toast = useToast()
  const [hostname, setHostname] = useState('')
  const [type, setType] = useState('A')
  const [content, setContent] = useState('')
  const [proxied, setProxied] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const [result, setResult] = useState<any>(null)

  const handleSync = async () => {
    setSaving(true)
    setError(undefined)
    setResult(null)
    try {
      const token = localStorage.getItem('token')
      const res = await fetch('/api/v1/integrations/cloudflare/dns/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ hostname, type, content, proxied }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.message || 'Sync failed')
      setResult(data)
      toast.success('DNS synced', 'Cloudflare record created or reused.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sync failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="panel p-5 sm:p-6">
      <h2 className="section-title">Cloudflare DNS sync</h2>
      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
        Create or reuse a DNS record in a connected Cloudflare zone.
      </p>
      <ErrorBanner message={error} />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Hostname">
          <Input value={hostname} onChange={(e) => setHostname(e.target.value)} placeholder="mc.example.com" />
        </Field>
        <Field label="Type">
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="A">A</option>
            <option value="AAAA">AAAA</option>
            <option value="CNAME">CNAME</option>
          </Select>
        </Field>
        <Field label="Content (IP or target)">
          <Input value={content} onChange={(e) => setContent(e.target.value)} placeholder="1.2.3.4" />
        </Field>
        <Field label="Proxied">
          <Select value={proxied ? 'yes' : 'no'} onChange={(e) => setProxied(e.target.value === 'yes')}>
            <option value="no">DNS only</option>
            <option value="yes">Proxied</option>
          </Select>
        </Field>
      </div>
      <div className="mt-4 flex items-center gap-2">
        <Button variant="primary" onClick={handleSync} loading={saving} disabled={saving || !hostname || !content}>
          {saving ? 'Syncing…' : 'Sync DNS record'}
        </Button>
      </div>
      {result ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Zone: {result.zone?.name} · Record: {result.record?.id} {result.created ? '(created)' : '(existing)'}
        </p>
      ) : null}
    </div>
  )
}

/* ---------------------------------------------------------------------- page */

export function AdminSettingsPage() {
  const { data, api } = useData()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const rawGroup = searchParams.get('group') as SettingsGroup | null
  const activeGroup: SettingsGroup = rawGroup && GROUP_IDS.includes(rawGroup) ? rawGroup : 'general'

  const setGroup = (next: string) => {
    const params = new URLSearchParams(searchParams)
    if (next === 'general') params.delete('group')
    else params.set('group', next)
    setSearchParams(params, { replace: true })
  }


  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow text-warning">Panel configuration</p>
        <h1 className="mt-2 text-[1.65rem] font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[2rem]">
          Settings
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Every change updates the stored backend settings and takes effect across the panel.
          state — no real configuration, email or network call is made.
        </p>
      </div>

      <Tabs
        ariaLabel="Settings groups"
        variant="pill"
        value={activeGroup}
        onChange={setGroup}
        tabs={GROUP_IDS.map((id) => ({ id, label: GROUP_META[id].label, icon: GROUP_META[id].icon }))}
      />

      <div role="tabpanel" id={`panel-${activeGroup}`} aria-labelledby={`tab-${activeGroup}`}>
        {activeGroup === 'general' ? <GeneralGroup settings={data.settings} /> : null}
        {activeGroup === 'registration' ? <RegistrationGroup settings={data.settings} /> : null}
        {activeGroup === 'appearance' ? <AppearanceDefaultsGroup settings={data.settings} /> : null}
        {activeGroup === 'infrastructure' ? <InfrastructureGroup settings={data.settings} /> : null}
        {activeGroup === 'integrations' ? <IntegrationsGroup settings={data.settings} /> : null}
      </div>

    </div>
  )
}

/* keep the imported type referenced for documentation builds */
export type { PanelData }
