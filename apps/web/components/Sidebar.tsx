'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/servers', label: 'Servers' },
  { href: '/nodes', label: 'Nodes' },
  { href: '/allocations', label: 'Allocations' },
  { href: '/monitoring', label: 'Monitoring' },
  { href: '/ai', label: 'AI Assistant' },
  { href: '/billing', label: 'Billing' },
  { href: '/domains', label: 'Domains' },
  { href: '/marketplace', label: 'Marketplace' },
  { href: '/themes', label: 'Themes' },
  { href: '/cloudflare', label: 'Cloudflare' },
  { href: '/admin', label: 'Admin' },
  { href: '/login', label: 'Login' },
];

export default function Sidebar() {
  const path = usePathname();
  return (
    <aside className="w-60 min-h-screen bg-surface border-r border-white/10 p-4">
      <div className="text-xl font-bold text-primary mb-6">SILENTPANEL</div>
      <nav className="space-y-1">
        {items.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            className={`block px-3 py-2 rounded-md text-sm ${path === i.href ? 'bg-primary/20 text-primary' : 'text-foreground/80 hover:bg-white/5'}`}
          >
            {i.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}