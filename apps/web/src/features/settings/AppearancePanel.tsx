import type { ReactNode } from 'react'
import {
  Check,
  Gauge,
  Moon,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
  Wand2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { Segmented } from '@/components/ui/helpers'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/store/ToastProvider'
import { THEME_PRESETS, useTheme } from '@/store/ThemeProvider'
import { ACCENT_OPTIONS, type AnimationIntensity, type AppearanceMode, type ThemePreset } from '@/types'
import { cn } from '@/lib/utils'

const PRESET_THUMBS: Record<ThemePreset, ReactNode> = {
  silent: (
    <div className="flex h-full w-full gap-1.5 bg-[#080d11] p-2">
      <div className="w-1/4 rounded-[3px] border border-white/8 bg-[#0d151a]" />
      <div className="flex flex-1 flex-col gap-1.5">
        <div className="h-1.5 w-2/5 rounded-full bg-white/25" />
        <div className="grid flex-1 grid-cols-2 gap-1.5">
          <div className="rounded-[4px] border border-white/8 bg-[#111a20]" />
          <div className="rounded-[4px] border border-white/8 bg-[#111a20]" />
        </div>
        <div className="h-2 w-2/5 rounded-full bg-[#2de2c4]" />
      </div>
    </div>
  ),
  prism: (
    <div
      className="flex h-full w-full gap-1.5 p-2"
      style={{
        background:
          'radial-gradient(circle at 15% 5%, rgba(45,226,196,0.4), transparent 55%), radial-gradient(circle at 95% 95%, rgba(255,180,90,0.28), transparent 55%), #08131d',
      }}
    >
      <div className="w-1/4 rounded-[8px] border border-white/25 bg-white/10" />
      <div className="flex flex-1 flex-col gap-1.5">
        <div className="h-3 rounded-[7px] border border-white/20 bg-white/10" />
        <div className="flex flex-1 gap-1.5">
          <div className="flex-1 rounded-[10px] border border-white/25 bg-white/12" />
          <div className="flex-1 rounded-[10px] border border-white/25 bg-white/12" />
        </div>
        <div className="h-2.5 w-1/2 rounded-full bg-[#2de2c4]" />
      </div>
    </div>
  ),
  nexus: (
    <div
      className="flex h-full w-full gap-1.5 bg-[#070b0f] p-2"
      style={{
        backgroundImage:
          'linear-gradient(to right, rgba(45,226,196,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(45,226,196,0.09) 1px, transparent 1px)',
        backgroundSize: '14px 14px',
      }}
    >
      <div className="w-1/5 border-l-2 border-[#2de2c4] bg-[#2de2c4]/10" />
      <div className="flex flex-1 flex-col gap-1.5">
        <div className="h-1.5 w-2/5 bg-white/25" />
        <div className="flex flex-1 gap-1.5">
          <div
            className="flex-1 border border-[#2de2c4]/50"
            style={{
              background: 'linear-gradient(135deg, rgba(45,226,196,0.24), rgba(45,226,196,0.02))',
              clipPath: 'polygon(0 0, calc(100% - 7px) 0, 100% 7px, 100% 100%, 7px 100%, 0 calc(100% - 7px))',
            }}
          />
          <div
            className="flex-1 border border-[#2de2c4]/50"
            style={{
              background: 'linear-gradient(135deg, rgba(45,226,196,0.24), rgba(45,226,196,0.02))',
              clipPath: 'polygon(0 0, calc(100% - 7px) 0, 100% 7px, 100% 100%, 7px 100%, 0 calc(100% - 7px))',
            }}
          />
        </div>
        <div className="h-2 w-1/2 bg-[#2de2c4]" />
      </div>
    </div>
  ),
  ember: (
    <div className="flex h-full w-full gap-1.5 bg-[#140d08] p-2">
      <div className="w-1/4 rounded-[6px] border border-white/8 bg-[#1c120a]" />
      <div className="flex flex-1 flex-col gap-1.5">
        <div className="h-1.5 w-2/5 rounded-full bg-white/25" />
        <div className="grid flex-1 grid-cols-2 gap-1.5">
          <div className="rounded-[6px] border border-white/8 bg-[#20150c]" />
          <div className="rounded-[6px] border border-white/8 bg-[#20150c]" />
        </div>
        <div className="h-2 w-2/5 rounded-full bg-[#ffbf5a]" />
      </div>
    </div>
  ),
  frost: (
    <div className="flex h-full w-full gap-1.5 bg-[#0a1016] p-2">
      <div className="w-1/4 rounded-[10px] border border-white/15 bg-white/5" />
      <div className="flex flex-1 flex-col gap-1.5">
        <div className="h-1.5 w-2/5 rounded-full bg-white/30" />
        <div className="grid flex-1 grid-cols-2 gap-1.5">
          <div className="rounded-[8px] border border-white/15 bg-white/8" />
          <div className="rounded-[8px] border border-white/15 bg-white/8" />
        </div>
        <div className="h-2 w-2/5 rounded-full bg-[#5cb8ff]" />
      </div>
    </div>
  ),
}

const ANIMATION_META: Record<AnimationIntensity, { label: string; description: string }> = {
  subtle: { label: 'Subtle', description: 'Short, quiet transitions with almost no movement.' },
  balanced: { label: 'Balanced', description: 'A polished default — gentle motion that never delays navigation.' },
  expressive: { label: 'Expressive', description: 'Rich transitions and staggered entrances for a bolder feel.' },
}

const BAR_HEIGHTS = [34, 44, 38, 56, 48, 62, 52, 70, 64, 58, 76, 68, 82, 72, 90, 78, 66, 74]

function ThemePreview() {
  const { prefs } = useTheme()
  const preset = THEME_PRESETS.find((item) => item.id === prefs.theme)
  return (
    <div
      className="preview-shell overflow-hidden rounded-[var(--radius-card)] border border-border"
      role="img"
      aria-label={`Live preview of the ${preset?.name ?? ''} theme with ${prefs.accent} accent in ${prefs.mode} mode`}
    >
      <div className="flex h-[338px]">
        <div className="preview-sidebar flex w-14 shrink-0 flex-col items-center gap-2 p-2 sm:w-16">
          <span className="mt-1 flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <svg viewBox="0 0 24 24" fill="none" className="size-3.5" aria-hidden="true">
              <path
                d="M6.5 6.5h7.7a2.6 2.6 0 0 1 0 5.2h-4.4a2.6 2.6 0 0 0 0 5.2h7.7"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className="mt-1 h-6 w-8 rounded-md bg-primary/20 ring-1 ring-primary/30" />
          <span className="h-6 w-8 rounded-md bg-foreground/6" />
          <span className="h-6 w-8 rounded-md bg-foreground/6" />
          <span className="mt-auto mb-1 size-6 rounded-full border border-border bg-secondary" />
        </div>

        <div className="min-w-0 flex-1 p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[7.5px] uppercase tracking-[0.18em] text-muted-foreground">Workspace</p>
              <p className="mt-0.5 text-[12.5px] font-semibold tracking-tight text-foreground">Dashboard</p>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="chip chip-success h-5 px-1.5 text-[8px]">
                <span className="status-dot" data-live="true" />
                Live
              </span>
              <span className="size-6 rounded-lg border border-border bg-secondary/60" />
              <span className="size-6 rounded-lg bg-primary/80" />
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="panel cut-card p-2.5">
              <p className="font-mono text-[7.5px] uppercase tracking-[0.12em] text-muted-foreground">Running</p>
              <p className="mt-0.5 text-[19px] font-semibold leading-none tracking-tight text-foreground">2</p>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-foreground/8">
                <div className="h-full w-2/3 rounded-full bg-primary" />
              </div>
            </div>
            <div className="panel cut-card p-2.5">
              <p className="font-mono text-[7.5px] uppercase tracking-[0.12em] text-muted-foreground">Memory</p>
              <p className="mt-0.5 text-[19px] font-semibold leading-none tracking-tight text-foreground">12 GB</p>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-foreground/8">
                <div className="h-full w-[58%] rounded-full bg-chart-2" style={{ background: 'var(--chart-2)' }} />
              </div>
            </div>
          </div>

          <div className="panel cut-card mt-2.5 overflow-hidden">
            <div className="flex items-center gap-2.5 p-2.5 pb-2">
              <img
                src="/images/cover-ember.png"
                alt=""
                className="size-9 shrink-0 rounded-lg object-cover"
                loading="lazy"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-medium text-foreground">Emberfall SMP</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[9px] text-muted-foreground">
                  <span className="status-dot bg-success" data-live="true" />
                  Running · Paper 1.21.4
                </p>
              </div>
              <span className="btn btn-primary btn-sm pointer-events-none h-6 px-2 text-[9px]">Open</span>
            </div>
            <div className="flex h-11 items-end gap-[3px] px-2.5 pb-2.5">
              {BAR_HEIGHTS.map((height, index) => (
                <span
                  key={index}
                  className="flex-1 rounded-t-[2px]"
                  style={{
                    height: `${height}%`,
                    background: 'var(--primary)',
                    opacity: 0.28 + (index / BAR_HEIGHTS.length) * 0.65,
                  }}
                />
              ))}
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="chip chip-primary h-5 px-1.5 text-[8px]">Enabled</span>
            <span className="chip h-5 px-1.5 text-[8px]">Paper</span>
            <span className="chip chip-warning h-5 px-1.5 text-[8px]">Snapshot</span>
            <span className="btn btn-secondary btn-sm pointer-events-none ml-auto h-6 px-2 text-[9px]">Restart</span>
          </div>
        </div>
      </div>
    </div>
  )
}

export function AppearancePanel() {
  const toast = useToast()
  const {
    prefs,
    effectiveReducedMotion,
    panelDefaults,
    setTheme,
    setAccent,
    setMode,
    setAnimation,
    setParticles,
    setReducedMotion,
    setLowPerformance,
    resetPreferences,
  } = useTheme()

  const isDefault = JSON.stringify(prefs) === JSON.stringify(panelDefaults)
  const defaultThemeName = THEME_PRESETS.find((item) => item.id === panelDefaults.theme)?.name ?? 'SILENT'
  const defaultAccentName = ACCENT_OPTIONS.find((item) => item.id === panelDefaults.accent)?.label ?? 'Teal'

  const particleNote = prefs.lowPerformance
    ? 'Hidden while low-performance mode is on.'
    : effectiveReducedMotion
      ? 'Hidden while reduced motion is active.'
      : undefined

  const handleReset = () => {
    resetPreferences()
    toast.info('Appearance reset', `Back to the panel defaults: ${defaultThemeName} · ${defaultAccentName}.`)
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 space-y-5">
        <section className="panel p-5 sm:p-6" aria-labelledby="theme-preset-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                <Palette className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 id="theme-preset-heading" className="section-title">
                  Theme preset
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Each preset changes the whole composition — surfaces, navigation, cards, motion and
                  dialogs — not just the accent colour.
                </p>
              </div>
            </div>
            <Chip tone="default">Saved locally</Chip>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3" role="group" aria-label="Theme preset">
            {THEME_PRESETS.map((preset) => {
              const active = prefs.theme === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTheme(preset.id)}
                  className={cn(
                    'group rounded-[var(--radius-card)] border p-3 text-left transition-all duration-200',
                    active
                      ? 'border-primary bg-primary/6 shadow-[0_0_0_1px_var(--primary),0_18px_40px_-24px_var(--primary)]'
                      : 'border-border bg-secondary/20 hover:border-border-strong hover:bg-secondary/40',
                  )}
                >
                  <div className="relative h-[88px] overflow-hidden rounded-[12px] border border-white/8">
                    {PRESET_THUMBS[preset.id]}
                    {active ? (
                      <span className="absolute right-2 top-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
                        <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-[13px] font-semibold tracking-[0.12em] text-foreground">{preset.name}</span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-primary">{preset.tagline}</span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">{preset.description}</p>
                </button>
              )
            })}
          </div>
        </section>

        <section className="panel p-5 sm:p-6" aria-labelledby="color-heading">
          <h2 id="color-heading" className="section-title">
            Colour &amp; appearance
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Pick one accent and a light or dark canvas. Everything else follows automatically.
          </p>

          <div className="mt-5">
            <p className="field-label" id="accent-label">
              Accent colour
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2.5" role="radiogroup" aria-labelledby="accent-label">
              {ACCENT_OPTIONS.map((option) => {
                const active = prefs.accent === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={`${option.label} accent`}
                    title={option.label}
                    onClick={() => setAccent(option.id)}
                    className={cn(
                      'group inline-flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-xs font-medium transition-all',
                      active
                        ? 'border-primary/50 bg-primary/10 text-foreground'
                        : 'border-border bg-secondary/30 text-muted-foreground hover:border-border-strong hover:text-foreground',
                    )}
                  >
                    <span
                      className="flex size-6 items-center justify-center rounded-full ring-2 ring-offset-2 ring-offset-background transition-shadow"
                      style={{
                        background: option.swatch,
                        boxShadow: active ? `0 0 16px -2px ${option.swatch}` : undefined,
                        // @ts-expect-error custom property for ring colour
                        '--tw-ring-color': active ? option.swatch : 'transparent',
                      }}
                    >
                      {active ? <Check className="size-3 text-[#06110f]" strokeWidth={3} aria-hidden="true" /> : null}
                    </span>
                    {option.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <div>
              <p className="field-label" id="mode-label">
                Appearance
              </p>
              <Segmented<AppearanceMode>
                ariaLabel="Appearance mode"
                value={prefs.mode}
                onChange={setMode}
                fullWidth
                className="mt-1.5"
                options={[
                  { value: 'dark', label: 'Dark', icon: <Moon /> },
                  { value: 'light', label: 'Light', icon: <Sun /> },
                ]}
              />
              <p className="field-hint">
                {prefs.mode === 'dark'
                  ? 'Midnight charcoal surfaces with luminous accents.'
                  : 'Soft daylight surfaces with deeper accent shades for contrast.'}
              </p>
            </div>

            <div>
              <p className="field-label" id="animation-label">
                Animation intensity
              </p>
              <Segmented<AnimationIntensity>
                ariaLabel="Animation intensity"
                value={prefs.animation}
                onChange={setAnimation}
                fullWidth
                className="mt-1.5"
                options={[
                  { value: 'subtle', label: 'Subtle', title: 'Subtle animation intensity' },
                  { value: 'balanced', label: 'Balanced', title: 'Balanced animation intensity' },
                  { value: 'expressive', label: 'Expressive', title: 'Expressive animation intensity' },
                ]}
              />
              <p className="field-hint">{ANIMATION_META[prefs.animation].description}</p>
            </div>
          </div>
        </section>

        <section className="panel p-5 sm:p-6" aria-labelledby="effects-heading">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
              <Wand2 className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="effects-heading" className="section-title">
                Motion &amp; effects
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Fine-tune ambience and performance. These options also respect your operating
                system’s motion preference.
              </p>
            </div>
          </div>

          <div className="mt-5 divide-y divide-border">
            <div className="pb-4">
              <Switch
                checked={prefs.particles}
                onCheckedChange={setParticles}
                label="Ambient particles"
                description={
                  particleNote
                    ? `Soft drifting particles behind the interface. ${particleNote}`
                    : 'Soft drifting particles behind the interface. They never intercept clicks; PRISM enables them by default.'
                }
              />
            </div>
            <div className="py-4">
              <Switch
                checked={prefs.reducedMotion}
                onCheckedChange={setReducedMotion}
                label="Reduced motion"
                description={
                  effectiveReducedMotion
                    ? 'Animations, chart transitions and particle effects are minimised. Your system also requests reduced motion.'
                    : 'Minimise animations, page transitions and chart motion across the whole app.'
                }
              />
            </div>
            <div className="pt-4">
              <Switch
                checked={prefs.lowPerformance}
                onCheckedChange={setLowPerformance}
                label="Low-performance mode"
                description="Turns off glass blur, ambient particles and chart animations on slower devices."
              />
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-[11.5px] leading-relaxed text-muted-foreground">
              <Gauge className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              Panel defaults: {defaultThemeName} · {defaultAccentName} ·{' '}
              {panelDefaults.mode === 'dark' ? 'Dark' : 'Light'}
            </p>
            <Button variant="outline" size="sm" onClick={handleReset} disabled={isDefault}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Reset to default
            </Button>
          </div>
        </section>
      </div>

      <aside className="min-w-0">
        <div className="space-y-4 xl:sticky xl:top-24">
          <section className="panel p-4 sm:p-5" aria-labelledby="preview-heading">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" aria-hidden="true" />
                <h2 id="preview-heading" className="section-title">
                  Live preview
                </h2>
              </div>
              <Chip tone="primary">Updates instantly</Chip>
            </div>
            <ThemePreview />
            <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
              This preview uses the real components and design tokens from the console, so what you
              see here is what every page, dialog and menu will use.
            </p>
          </section>
          <ul className="space-y-1.5 px-1 text-[11.5px] leading-relaxed text-muted-foreground">
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              Preferences persist in this browser and apply across user and admin workspaces.
            </li>
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              Reduced motion and low-performance options override particles and blur everywhere.
            </li>
          </ul>
        </div>
      </aside>
    </div>
  )
}
