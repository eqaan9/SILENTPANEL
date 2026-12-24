import { useState } from 'react';
import { RefreshCw, Plus, ShieldAlert } from 'lucide-react';
import { DnsRecord, TunnelRoute } from '../../types/panel';
import { Button, Input, Modal, SectionHeader, Select, StatusLabel } from '../ui/Primitives';

interface NetworkDomainsViewProps {
  initialTab: 'domains' | 'dns' | 'cloudflare' | 'tunnels' | 'reverse-proxy' | 'ssl';
  dnsRecords: DnsRecord[];
  tunnels: TunnelRoute[];
  onAddDns: (rec: DnsRecord) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function NetworkDomainsView({
  initialTab,
  dnsRecords,
  tunnels,
  onAddDns,
  onNotify,
}: NetworkDomainsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [type, setType] = useState<DnsRecord['type']>('A');
  const [name, setName] = useState('');
  const [content, setContent] = useState('');

  const handleAdd = () => {
    if (!name.trim() || !content.trim()) return;
    onAddDns({
      id: `dns-${Date.now()}`,
      type,
      name: name.trim(),
      content: content.trim(),
      proxied: false,
      ttl: '300s',
      status: 'pending',
    });
    setName('');
    setContent('');
    setModalOpen(false);
    onNotify('DNS record drafted', 'Added to local preview zone.', 'success');
  };

  return (
    <div className="flex flex-col gap-6 sp-enter">
      <SectionHeader
        title={
          initialTab === 'cloudflare'
            ? 'Cloudflare Integration'
            : initialTab === 'tunnels'
              ? 'Tunnel Management'
              : initialTab === 'dns'
                ? 'DNS Records'
                : initialTab === 'ssl'
                  ? 'SSL & Origin TLS'
                  : initialTab === 'reverse-proxy'
                    ? 'Reverse Proxy (Nginx)'
                    : 'Domains & Routing'
        }
        description="Separate account credentials, active tunnel ingress health, public hostname routing, and DNS verification."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => onNotify('Zone check complete', 'Preview verified tunnel vs DNS scope separation.', 'info')}>
              <RefreshCw className="w-3.5 h-3.5" /> Verify Routes
            </Button>
            <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Add DNS Record
            </Button>
          </>
        }
      />

      {/* Least-privilege warning banner */}
      <div
        className="flex items-start gap-3 p-4 rounded-xl text-[13px]"
        style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}
      >
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--sp-secondary)' }} />
        <div style={{ color: 'var(--sp-text-muted)' }}>
          Tunnel connectivity tokens are strictly isolated from DNS Zone Write scopes. Verify both tunnel health and DNS records separately before routing live player traffic.
        </div>
      </div>

      {/* Tunnel Routes */}
      {(initialTab === 'cloudflare' || initialTab === 'tunnels' || initialTab === 'domains' || initialTab === 'reverse-proxy') && (
        <section className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          <div className="px-5 py-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--sp-border)' }}>
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>
              Active Tunnel Routes
            </h2>
            <span className="text-xs font-mono" style={{ color: 'var(--sp-text-subtle)' }}>
              {tunnels.filter((t) => t.status === 'healthy').length}/{tunnels.length} healthy
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b text-[11px]" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                  <th className="py-2.5 px-5">Public Hostname</th>
                  <th className="py-2.5 px-3">Origin Service</th>
                  <th className="py-2.5 px-3">Tunnel</th>
                  <th className="py-2.5 px-3">Origin TLS</th>
                  <th className="py-2.5 px-5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
                {tunnels.map((t) => (
                  <tr key={t.id} className="hover:bg-[var(--sp-surface-hover)]">
                    <td className="py-3 px-5 font-mono text-xs font-medium" style={{ color: 'var(--sp-text)' }}>{t.hostname}</td>
                    <td className="py-3 px-3 font-mono text-xs" style={{ color: 'var(--sp-text-muted)' }}>{t.service}</td>
                    <td className="py-3 px-3 text-xs" style={{ color: 'var(--sp-text-muted)' }}>{t.tunnelName}</td>
                    <td className="py-3 px-3 text-xs" style={{ color: 'var(--sp-text-muted)' }}>{t.originTls ? 'Verified Full (Strict)' : 'Local HTTP'}</td>
                    <td className="py-3 px-5">
                      <StatusLabel tone={t.status === 'healthy' ? 'success' : t.status === 'degraded' ? 'warning' : 'danger'} text={t.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* DNS Table */}
      {(initialTab === 'dns' || initialTab === 'domains' || initialTab === 'cloudflare' || initialTab === 'ssl') && (
        <section className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          <div className="px-5 py-4 border-b" style={{ borderColor: 'var(--sp-border)' }}>
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>
              DNS Records (silentpanel.net)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b text-[11px]" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                  <th className="py-2.5 px-5">Type</th>
                  <th className="py-2.5 px-3">Name</th>
                  <th className="py-2.5 px-3">Content</th>
                  <th className="py-2.5 px-3">Proxy</th>
                  <th className="py-2.5 px-3">TTL</th>
                  <th className="py-2.5 px-5">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
                {dnsRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--sp-surface-hover)]">
                    <td className="py-3 px-5 font-mono text-xs font-semibold" style={{ color: 'var(--sp-accent)' }}>{r.type}</td>
                    <td className="py-3 px-3 font-mono text-xs" style={{ color: 'var(--sp-text)' }}>{r.name}</td>
                    <td className="py-3 px-3 font-mono text-xs" style={{ color: 'var(--sp-text-muted)' }}>{r.content}</td>
                    <td className="py-3 px-3 text-xs" style={{ color: 'var(--sp-text-muted)' }}>{r.proxied ? 'Cloudflare Proxy' : 'DNS Only'}</td>
                    <td className="py-3 px-3 font-mono text-xs" style={{ color: 'var(--sp-text-subtle)' }}>{r.ttl}</td>
                    <td className="py-3 px-5">
                      <StatusLabel tone={r.status === 'verified' ? 'success' : r.status === 'pending' ? 'warning' : 'danger'} text={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add DNS Record"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleAdd}>Save Record</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Select label="Record Type" value={type} onChange={(e) => setType(e.target.value as DnsRecord['type'])}>
            <option value="A">A (IPv4)</option>
            <option value="CNAME">CNAME</option>
            <option value="SRV">SRV (Minecraft Port)</option>
            <option value="TXT">TXT</option>
          </Select>
          <Input label="Hostname" value={name} onChange={(e) => setName(e.target.value)} placeholder="mc.example.com" className="font-mono" />
          <Input label="Content" value={content} onChange={(e) => setContent(e.target.value)} placeholder="194.163.142.18" className="font-mono" />
        </div>
      </Modal>
    </div>
  );
}
