'use client';
import Link from 'next/link';
import React from 'react';

export function Card({ children, className = '', title, subtitle, action }: { children?: React.ReactNode; className?: string; title?: React.ReactNode; subtitle?: string; action?: React.ReactNode }) {
  return (
    <section className={`sp-card ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-border/60">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-bold tracking-tight">{title}</h2>}
            {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight sp-glow-text">{title}</h1>
        {subtitle && <p className="text-sm text-muted mt-1 max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone = 'default', icon }: { label: string; value: React.ReactNode; hint?: string; tone?: 'default' | 'success' | 'danger' | 'warning' | 'accent'; icon?: string }) {
  const color = tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-danger' : tone === 'warning' ? 'text-warning' : tone === 'accent' ? 'text-accent' : '';
  const tile = tone === 'success' ? 'green' : tone === 'danger' ? 'red' : tone === 'warning' ? 'amber' : tone === 'accent' ? 'blue' : '';
  return (
    <div className="sp-card px-4 py-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[10px] uppercase tracking-[0.12em] text-muted font-bold">{label}</div>
        <div className={`text-[26px] leading-tight font-extrabold mt-1.5 tabular-nums ${color}`}>{value}</div>
        {hint && <div className="text-[11px] text-muted mt-1 truncate">{hint}</div>}
      </div>
      {icon && <div className={`sp-icon-tile ${tile}`}>{icon}</div>}
    </div>
  );
}

export function Ring({ value, label, sublabel, color = 'var(--primary)', size = 108 }: { value: number; label: string; sublabel?: string; color?: string; size?: number }) {
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const r = 42;
  const c = 2 * Math.PI * r;
  const dash = (pct / 100) * c;
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" strokeWidth="8" className="sp-ring-track" />
          <circle cx="50" cy="50" r={r} fill="none" strokeWidth="8" stroke={color} strokeLinecap="round" strokeDasharray={`${dash} ${c - dash}`} />
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-lg font-extrabold tabular-nums">{Math.round(pct)}%</div>
            {sublabel && <div className="text-[9px] text-muted">{sublabel}</div>}
          </div>
        </div>
      </div>
      <div className="text-[11px] text-muted font-semibold">{label}</div>
    </div>
  );
}

export function Badge({ children, tone = 'default' }: { children: React.ReactNode; tone?: 'default' | 'success' | 'danger' | 'warning' | 'primary' }) {
  const cls = tone === 'success' ? 'sp-badge-success' : tone === 'danger' ? 'sp-badge-danger' : tone === 'warning' ? 'sp-badge-warning' : tone === 'primary' ? 'sp-badge-primary' : '';
  return <span className={`sp-badge ${cls}`}>{children}</span>;
}

export function StateBadge({ state }: { state?: string }) {
  const s = state ?? 'offline';
  const tone = s === 'running' ? 'success' : s === 'starting' || s === 'installing' || s === 'stopping' || s === 'transferring' ? 'warning' : s === 'error' || s === 'crashed' ? 'danger' : 'default';
  return <Badge tone={tone as any}>{s}</Badge>;
}

export function Empty({ title, hint, icon = '◇', children }: { title: string; hint?: string; icon?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4">
      <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 grid place-items-center text-2xl text-muted/70 mb-3">{icon}</div>
      <div className="font-bold text-sm">{title}</div>
      {hint && <div className="text-xs text-muted mt-1 max-w-md">{hint}</div>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error?: string | null }) {
  if (!error) return null;
  return <div className="text-xs text-danger bg-danger/10 border border-danger/30 rounded-xl px-3 py-2">{error}</div>;
}

export function Notice({ children, tone = 'default' }: { children: React.ReactNode; tone?: 'default' | 'warning' | 'danger' | 'success' | 'primary' }) {
  const border = tone === 'warning' ? 'border-warning/40 bg-warning/10 text-warning' : tone === 'danger' ? 'border-danger/40 bg-danger/10 text-danger' : tone === 'success' ? 'border-success/40 bg-success/10 text-success' : tone === 'primary' ? 'border-primary/40 bg-primary/10 text-foreground' : 'border-border bg-surface2/70 text-muted';
  return <div className={`text-xs border rounded-xl px-3 py-2.5 leading-relaxed ${border}`}>{children}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="sp-label">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted mt-1">{hint}</span>}
    </label>
  );
}

export function Table({ headers, children }: { headers: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="sp-table">
        <thead>
          <tr>{headers.map((h, i) => <th key={i}>{h}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Tabs({ tabs, active }: { tabs: { href: string; label: string; icon?: string }[]; active: string }) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-border -mx-1 px-1">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} className={`sp-tab ${active === t.href ? 'sp-tab-active' : ''}`}>
          {t.icon && <span className="mr-1.5 opacity-80">{t.icon}</span>}{t.label}
        </Link>
      ))}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 text-muted text-sm py-8">
      <span className="inline-block w-4 h-4 rounded-full border-2 border-border border-t-primary animate-spin" />
      {label ?? 'Loading...'}
    </div>
  );
}

export function Bar({ value, max = 100, tone = 'primary' }: { value: number; max?: number; tone?: 'primary' | 'success' | 'warning' | 'danger' | 'accent' }) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  const bg = tone === 'success' ? 'bg-success' : tone === 'warning' ? 'bg-warning' : tone === 'danger' ? 'bg-danger' : tone === 'accent' ? 'bg-accent' : 'bg-primary';
  return (
    <div className="h-1.5 rounded-full bg-surface2 overflow-hidden">
      <div className={`h-full ${bg} transition-all`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Sparkline({ points, height = 44, color = 'var(--accent)' }: { points: number[]; height?: number; color?: string }) {
  if (!points?.length) return <div className="text-[11px] text-muted">No history yet</div>;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const range = max - min || 1;
  const w = 200;
  const y = (p: number) => height - ((p - min) / range) * (height - 4) - 2;
  const coords = points.length === 1
    ? `0,${y(points[0])} ${w},${y(points[0])}`
    : points.map((p, i) => `${(i / (points.length - 1)) * w},${y(p)}`).join(' ');
  const area = `0,${height} ${coords} ${w},${height}`;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <polygon points={area} fill={color} opacity="0.12" />
      <polyline fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={coords} />
    </svg>
  );
}

export function AreaChart({ points, height = 120, color = 'var(--primary)' }: { points: number[]; height?: number; color?: string }) {
  if (!points?.length) return <div className="h-[120px] grid place-items-center text-[11px] text-muted border border-dashed border-border rounded-xl">No metric history yet</div>;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const range = max - min || 1;
  const w = 320;
  const y = (p: number) => height - ((p - min) / range) * (height - 10) - 5;
  const coords = points.length === 1
    ? `0,${y(points[0])} ${w},${y(points[0])}`
    : points.map((p, i) => `${(i / (points.length - 1)) * w},${y(p)}`).join(' ');
  const area = `0,${height} ${coords} ${w},${height}`;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <polygon points={area} fill={color} opacity="0.16" />
      <polyline fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={coords} />
    </svg>
  );
}

export interface DiagnosticItem {
  code: string;
  severity: 'error' | 'warning' | 'info' | string;
  title: string;
  message: string;
  action?: string;
}

export function Diagnostics({ items, className = '' }: { items?: DiagnosticItem[] | null; className?: string }) {
  if (!items || items.length === 0) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      {items.map((d, i) => {
        const tone = d.severity === 'error' ? 'border-danger/40 bg-danger/10' : d.severity === 'warning' ? 'border-warning/40 bg-warning/10' : 'border-primary/35 bg-primary/10';
        const titleColor = d.severity === 'error' ? 'text-danger' : d.severity === 'warning' ? 'text-warning' : 'text-[color-mix(in_srgb,var(--primary)_55%,white)]';
        return (
          <div key={`${d.code}-${i}`} className={`rounded-xl border px-3 py-2.5 text-xs ${tone}`}>
            <div className={`font-bold ${titleColor}`}>{d.title}</div>
            <div className="text-foreground/85 mt-0.5 leading-relaxed">{d.message}</div>
            {d.action && <div className="text-muted mt-1 leading-relaxed">{d.action}</div>}
          </div>
        );
      })}
    </div>
  );
}

export function CopyButton({ text, label = 'Copy', className = '' }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = React.useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      try { document.execCommand('copy'); } catch {}
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }
  return (
    <button type="button" onClick={copy} className={`sp-btn sp-btn-ghost text-xs px-2.5 py-1.5 ${className}`} title={`Copy ${text}`}>
      {copied ? '✓ Copied' : `⧉ ${label}`}
    </button>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="inline-flex items-center gap-2 cursor-pointer text-sm">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={`w-9 h-5 rounded-full border transition-colors relative ${checked ? 'bg-primary border-primary' : 'bg-surface2 border-border'}`}>
        <span className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
      {label && <span>{label}</span>}
    </label>
  );
}
