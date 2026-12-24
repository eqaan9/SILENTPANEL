'use client';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, Notice, PageHeader } from '@/components/ui';

export default function AdminReverseProxyPage() {
  return (
    <AdminPage>
      <PageHeader title="Reverse Proxy" subtitle="Information about how SILENTPANEL is published behind Nginx." />
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Current setup">
          <div className="space-y-3 text-sm">
            <p className="text-muted">The installer writes an Nginx site at <span className="font-mono text-xs">/etc/nginx/sites-available/silentpanel</span> and proxies the panel domain to the API (port 3001) and web app (port 3000). It enables TLS with Certbot when a domain is provided.</p>
            <p className="text-muted">The web and API services run through systemd units installed by the panel installer.</p>
            <Notice>Proxy host editing is not available in the UI yet. Use the installer domain flow or edit the Nginx site file on the host.</Notice>
          </div>
        </Card>
        <Card title="Related network settings">
          <div className="grid gap-2">
            <Link href="/admin/domains" className="sp-card-2 p-3 hover:border-primary/50"><div className="text-sm font-semibold">Domains</div><div className="text-[11px] text-muted">Verify panel and game hostnames</div></Link>
            <Link href="/admin/cloudflare" className="sp-card-2 p-3 hover:border-primary/50"><div className="text-sm font-semibold">Cloudflare</div><div className="text-[11px] text-muted">Manage DNS and proxy records</div></Link>
            <Link href="/admin/tunnels" className="sp-card-2 p-3 hover:border-primary/50"><div className="text-sm font-semibold">Tunnels</div><div className="text-[11px] text-muted">Playit tunnels for game servers</div></Link>
          </div>
        </Card>
      </div>
    </AdminPage>
  );
}
