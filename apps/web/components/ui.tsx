'use client';
import Link from 'next/link';
import React from 'react';

export function Card({ children, className = '', title, subtitle, action }: { children?: React.ReactNode; className?: string; title?: React.ReactNode; subtitle?: string; action?: React.ReactNode }) {
  return (
    <section className={`sp-card ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-border">
          <div>
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted mt-1 max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone = 'default' }: { label: string; value: React.ReactNode; hint?: string; tone?: 'default' | 'success' | 'danger' | 'warning' | 'accent' }) {
  const color = tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-danger' : tone === 'warning' ? 'text-warning' : tone === 'accent' ? 'text-accent' : '';
  return (
    <div className="sp-card px-4 py-3.5">
      <div className="text-[11px] uppercase tracking-wider text-muted font-semibold">{label}</div>
      <div className={`text-2xl font-bold mt-1.5 tabular-nums ${color}`}>{value}</div>
      {hint && <div className="text-[11px] text-muted mt-1">{hint}</div>}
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
      <div className="text-3xl text-muted/60 mb-2">{icon}</div>
      <div className="font-semibold text-sm">{title}</div>
      {hint && <div className="text-xs text-muted mt-1 max-w-md">{hint}</div>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error?: string | null }) {
  if (!error) return null;
  return <div className="text-xs text-danger bg-danger/10 border border-danger/30 rounded-lg px-3 py-2">{error}</div>;
}

export function Notice({ children, tone = 'default' }: { children: React.ReactNode; tone?: 'default' | 'warning' | 'danger' | 'success' | 'primary' }) {
  const border = tone === 'warning' ? 'border-warning/40 bg-warning/10 text-warning' : tone === 'danger' ? 'border-danger/40 bg-danger/10 text-danger' : tone === 'success' ? 'border-success/40 bg-success/10 text-success' : tone === 'primary' ? 'border-accent/40 bg-accent/10 text-accent' : 'border-border bg-surface2 text-muted';
  return <div className={`text-xs border rounded-lg px-3 py-2 ${border}`}>{children}</div>;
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
        <Link key={t.href} href={t.href} className={`px-3 py-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${active === t.href ? 'border-primary text-foreground' : 'border-transparent text-muted hover:text-foreground'}`}>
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
  const coords = points.map((p, i) => `${(i / Math.max(points.length - 1, 1)) * w},${height - ((p - min) / range) * (height - 4) - 2}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <polyline fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={coords} />
    </svg>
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
