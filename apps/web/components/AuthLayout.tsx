import Link from 'next/link';
import Logo from './Logo';

export default function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="sp-env min-h-screen grid lg:grid-cols-[1.05fr_1fr]">
      <div className="hidden lg:flex flex-col justify-between p-10 relative overflow-hidden border-r border-border">
        <div className="sp-pixel-panel absolute inset-0 opacity-60 pointer-events-none" />
        <div className="relative">
          <Link href="/"><Logo /></Link>
        </div>
        <div className="relative max-w-md">
          <div className="text-[11px] uppercase tracking-[0.2em] text-accent font-bold mb-3">Game panel · reimagined</div>
          <h2 className="text-3xl font-extrabold leading-tight mb-3">Run Minecraft servers without friction.</h2>
          <p className="text-sm text-muted leading-relaxed">Deploy Paper, Fabric or Forge in seconds. Manage files, backups, plugins and players from one clean panel.</p>
          <div className="grid grid-cols-2 gap-3 mt-7">
            {[
              ['⛏', 'One-click deploy', 'Automated container setup'],
              ['⛁', 'Safe backups', 'Checksum verified archives'],
              ['◈', 'Mod marketplace', 'Modrinth and CurseForge'],
              ['✦', 'AI assistant', 'Server-aware guidance'],
            ].map(([icon, title, hint]) => (
              <div key={title} className="sp-card px-3.5 py-3">
                <div className="text-lg mb-1">{icon}</div>
                <div className="text-xs font-semibold">{title}</div>
                <div className="text-[11px] text-muted mt-0.5">{hint}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative text-[11px] text-muted">© {new Date().getFullYear()} SILENTPANEL · Secure Minecraft hosting</div>
      </div>

      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="lg:hidden mb-8"><Link href="/"><Logo /></Link></div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="text-sm text-muted mt-1.5 mb-6">{subtitle}</p>}
          {!subtitle && <div className="mb-6" />}
          {children}
          {footer && <div className="mt-5 text-xs text-muted text-center">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
