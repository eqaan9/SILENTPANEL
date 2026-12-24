export function LogoMark({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="spg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--primary)" />
          <stop offset="100%" stopColor="var(--accent)" />
        </linearGradient>
      </defs>
      <path d="M32 4 56 15v20c0 13-9.5 21.5-24 25C17.5 56.5 8 48 8 35V15z" fill="url(#spg)" opacity="0.18" stroke="url(#spg)" strokeWidth="2.5" />
      <path d="M20 24h14c5 0 8 2.5 8 6s-3 6-8 6h-8c-3 0-5 1.5-5 3.5S23 43 26 43h16" fill="none" stroke="url(#spg)" strokeWidth="5" strokeLinecap="square" />
      <rect x="44" y="44" width="6" height="6" fill="var(--accent)" opacity="0.9" />
      <rect x="14" y="14" width="4" height="4" fill="var(--primary)" opacity="0.8" />
    </svg>
  );
}

export default function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <LogoMark size={30} />
      {!compact && (
        <div className="leading-none">
          <div className="text-[15px] font-extrabold tracking-[0.16em]">SILENT<span className="text-accent">PANEL</span></div>
          <div className="text-[9px] tracking-[0.28em] text-muted uppercase mt-1">Minecraft Hosting</div>
        </div>
      )}
    </div>
  );
}
