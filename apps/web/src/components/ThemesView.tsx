import { Check, RotateCcw, MousePointerClick } from 'lucide-react';
import { THEME_PRESETS } from '../data/seedData';
import { DensityMode, MotionMode, ThemeId, UserPreferences } from '../types/panel';
import { Button, SectionHeader, Toggle } from './ui/Primitives';

interface ThemesViewProps {
  preferences: UserPreferences;
  onUpdate: (patch: Partial<UserPreferences>) => void;
  onReset: () => void;
}

const ACCENT_OPTIONS = [
  { label: 'Theme Default', value: null, swatch: 'transparent' },
  { label: 'Emerald', value: '#10b981', swatch: '#10b981' },
  { label: 'Cyan', value: '#06b6d4', swatch: '#06b6d4' },
  { label: 'Violet', value: '#8b5cf6', swatch: '#8b5cf6' },
  { label: 'Amber', value: '#f59e0b', swatch: '#f59e0b' },
  { label: 'Coral', value: '#f43f5e', swatch: '#f43f5e' },
  { label: 'Brass Gold', value: '#d4a843', swatch: '#d4a843' },
];

export function ThemesView({ preferences, onUpdate, onReset }: ThemesViewProps) {
  const selectTheme = (theme: ThemeId) => {
    onUpdate({ theme, customAccent: null });
  };

  return (
    <div className="flex flex-col gap-8 sp-enter">
      <SectionHeader
        title="Themes & Customization"
        description="Every choice below updates the live SilentPanel workspace immediately and saves automatically to your browser."
        actions={
          <Button variant="secondary" size="sm" onClick={onReset}>
            <RotateCcw className="w-3.5 h-3.5" /> Reset defaults
          </Button>
        }
      />

      {/* 7 Real Live Themes Grid */}
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>
            Interface theme
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--sp-text-muted)' }}>
            Choose between six atmospheric dark palettes and one crisp daylight theme.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {THEME_PRESETS.map((preset) => {
            const active = preferences.theme === preset.id;
            return (
              <button
                key={preset.id}
                onClick={() => selectTheme(preset.id)}
                className="group text-left rounded-xl p-4 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sp-accent)]"
                style={{
                  backgroundColor: 'var(--sp-surface)',
                  border: active
                    ? '1.5px solid var(--sp-accent)'
                    : '1px solid var(--sp-border)',
                }}
              >
                {/* Miniature Live Preview Canvas */}
                <div
                  className="rounded-lg p-3 mb-3.5 flex flex-col gap-2 border overflow-hidden"
                  style={{
                    backgroundColor: preset.swatches.bg,
                    borderColor: preset.mode === 'light' ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.08)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: preset.swatches.accent }} />
                      <span
                        className="h-2 w-12 rounded-sm"
                        style={{
                          backgroundColor: preset.mode === 'light' ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.18)',
                        }}
                      />
                    </div>
                    <span className="h-2 w-5 rounded-sm" style={{ backgroundColor: preset.swatches.secondary }} />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="h-7 rounded" style={{ backgroundColor: preset.swatches.surface }} />
                    <div className="col-span-2 h-7 rounded p-1.5 flex items-end gap-1" style={{ backgroundColor: preset.swatches.surface }}>
                      <div className="w-full h-1.5 rounded-full" style={{ backgroundColor: preset.swatches.accent, opacity: 0.9 }} />
                      <div className="w-1/2 h-1.5 rounded-full" style={{ backgroundColor: preset.swatches.secondary, opacity: 0.6 }} />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>
                    {preset.name}
                  </span>
                  {active ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--sp-accent)' }}>
                      <Check className="w-3.5 h-3.5" /> Active
                    </span>
                  ) : (
                    <span className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>
                      {preset.mode === 'light' ? 'Light' : 'Dark'}
                    </span>
                  )}
                </div>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--sp-text-muted)' }}>
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Accent Override & Visual Tuning */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section
          className="rounded-xl p-6 flex flex-col gap-5"
          style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}
        >
          <div>
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>
              Accent color override
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--sp-text-muted)' }}>
              Keep the selected theme surfaces while shifting primary action accents.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {ACCENT_OPTIONS.map((opt) => {
              const selected = preferences.customAccent === opt.value;
              return (
                <button
                  key={opt.label}
                  onClick={() => onUpdate({ customAccent: opt.value })}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: selected ? 'var(--sp-accent-soft)' : 'var(--sp-bg-elevated)',
                    border: selected ? '1px solid var(--sp-accent)' : '1px solid var(--sp-border)',
                    color: selected ? 'var(--sp-text)' : 'var(--sp-text-muted)',
                  }}
                >
                  {opt.value ? (
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: opt.swatch }} />
                  ) : (
                    <span className="w-3 h-3 rounded-full border shrink-0" style={{ borderColor: 'var(--sp-border-strong)' }} />
                  )}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t flex flex-col gap-3" style={{ borderColor: 'var(--sp-border)' }}>
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-medium" style={{ color: 'var(--sp-text)' }}>
                Player backdrop intensity
              </span>
              <span className="font-mono tabular-nums text-xs" style={{ color: 'var(--sp-text-muted)' }}>
                {preferences.backgroundIntensity}%
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={85}
              value={preferences.backgroundIntensity}
              onChange={(e) => onUpdate({ backgroundIntensity: Number(e.target.value) })}
              className="w-full accent-[var(--sp-accent)]"
            />
            <p className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>
              Adjusts the visibility of the voxel landscape artwork inside the Player Server Console.
            </p>
          </div>
        </section>

        <section
          className="rounded-xl p-6 flex flex-col gap-5"
          style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}
        >
          <div>
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>
              Layout, motion & cursor
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--sp-text-muted)' }}>
              Tune ergonomics and accessibility for desktop monitors or low-power devices.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium" style={{ color: 'var(--sp-text)' }}>
              Interface density
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
              {(['comfortable', 'compact'] as DensityMode[]).map((d) => (
                <button
                  key={d}
                  onClick={() => onUpdate({ density: d })}
                  className="py-1.5 text-xs font-medium rounded-md capitalize transition-colors"
                  style={{
                    backgroundColor: preferences.density === d ? 'var(--sp-surface-active)' : 'transparent',
                    color: preferences.density === d ? 'var(--sp-text)' : 'var(--sp-text-muted)',
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium" style={{ color: 'var(--sp-text)' }}>
              Animation quality
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
              {(['high', 'balanced', 'reduced'] as MotionMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => onUpdate({ motion: m })}
                  className="py-1.5 text-xs font-medium rounded-md capitalize transition-colors"
                  style={{
                    backgroundColor: preferences.motion === m ? 'var(--sp-surface-active)' : 'transparent',
                    color: preferences.motion === m ? 'var(--sp-text)' : 'var(--sp-text-muted)',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t flex flex-col gap-4" style={{ borderColor: 'var(--sp-border)' }}>
            <Toggle
              checked={preferences.particlesEnabled}
              onChange={(next) => onUpdate({ particlesEnabled: next })}
              label="Atmospheric particles"
              description="Subtle drifting ember and aurora motes inside the player environment."
            />
            <Toggle
              checked={preferences.cursor === 'sword'}
              onChange={(next) => onUpdate({ cursor: next ? 'sword' : 'default' })}
              label="Minecraft sword cursor"
              description="Optional lightweight diamond blade cursor on desktop. Text inputs keep the normal I-beam."
            />
            {preferences.cursor === 'sword' && (
              <div
                className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg"
                style={{ backgroundColor: 'var(--sp-accent-soft)', color: 'var(--sp-accent)' }}
              >
                <MousePointerClick className="w-3.5 h-3.5 shrink-0" />
                <span>Custom sword cursor is active across buttons and workspace panels.</span>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
