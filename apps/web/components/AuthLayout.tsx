import Link from 'next/link';
import Logo from './Logo';

export default function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="sp-env min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
      <div className="hidden lg:flex flex-col justify-between p-10 relative overflow-hidden border-r border-border/60">
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: "linear-gradient(180deg, rgba(8,6,16,.35), rgba(8,6,16,.88)), url('/server-banner.jpg')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(600px_300px_at_20%_10%,color-mix(in_srgb,var(--primary)_28%,transparent),transparent_70%)]" />
        <div className="relative">
          <Link href="/"><Logo /></Link>
        </div>
        <div className="relative max-w-md">
          <div className="text-[11px] uppercase tracking-[0.22em] text-accent font-extrabold mb-3">Minecraft Hosting · Reimagined</div>
          <h2 className="text-4xl font-extrabold leading-tight mb-3 sp-glow-text">Run Minecraft servers without friction.</h2>
          <p className="text-sm text-muted leading-relaxed">Deploy Paper, Fabric or Forge in seconds. Manage files, backups, plugins, players and Playit.gg public addresses from one clean panel.</p>
          <div className="grid grid-cols-2 gap-3 mt-7">
            {[
              ['⛏', 'One-click deploy', 'Automated container setup'],
              ['⛁', 'Safe backups', 'Checksum verified archives'],
              ['◈', 'Mod marketplace', 'Modrinth and CurseForge'],
              ['⇌', 'Playit.gg tunnels', 'Public join address'],
            ].map(([icon, title, hint]) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-black/35 backdrop-blur px-3.5 py-3">
                <div className="text-lg mb-1">{icon}</div>
                <div className="text-xs font-bold">{title}</div>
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
          <div className="sp-card p-6">
            <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
            {subtitle && <p className="text-sm text-muted mt-1.5 mb-6">{subtitle}</p>}
            {!subtitle && <div className="mb-6" />}
            {children}
          </div>
          {footer && <div className="mt-5 text-xs text-muted text-center">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
