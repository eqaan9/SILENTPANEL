'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Card, Empty, ErrorNote, Field, Notice, Spinner, Table } from '@/components/ui';

export default function NetworkPage() {
  const params = useParams();
  const id = params.id as string;
  const [allocations, setAllocations] = useState<any[]>([]);
  const [tunnels, setTunnels] = useState<any[] | null>(null);
  const [secret, setSecret] = useState('');
  const [hasPlayit, setHasPlayit] = useState(false);
  const [name, setName] = useState('Minecraft');
  const [port, setPort] = useState(25565);
  const [protocol, setProtocol] = useState('tcp');
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState('');

  const load = async () => {
    try {
      setAllocations(await api<any[]>(`/servers/${id}/allocations`));
      setTunnels(await api<any[]>(`/servers/${id}/tunnels`));
      const p = await api<any>('/integrations/playit').catch(() => null);
      setHasPlayit(Boolean(p?.provider));
    } catch (e: any) { setErr(e.message); setTunnels([]); }
  };
  useEffect(() => { if (id) load(); }, [id]);

  async function act(label: string, fn: () => Promise<any>) {
    setBusy(label); setErr(''); setStatus('');
    try { await fn(); } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); await load(); }
  }

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <Card title="Server allocations" subtitle="Ports assigned to this server by the node.">
        {allocations.length === 0 ? <Empty title="No allocations" hint="An administrator must assign an allocation on the same node." icon="⇄" /> : (
          <Table headers={['Address', 'Port', 'Alias', 'Role']}>
            {allocations.map((a) => (
              <tr key={a.id}>
                <td className="font-mono text-xs">{a.ip}</td>
                <td className="tabular-nums font-semibold">{a.port}</td>
                <td>{a.alias || '—'}</td>
                <td>{a.primary ? <span className="sp-badge sp-badge-primary">primary</span> : <span className="sp-badge">extra</span>}</td>
              </tr>
            ))}
          </Table>
        )}
        <div className="mt-3"><Notice>Connect to your server with the primary address shown above. Extra ports can be used for voice chat or additional services.</Notice></div>
      </Card>

      <div className="space-y-4">
        <Card title="Playit tunnel" subtitle="Expose your server without port forwarding. Requires a Playit agent secret key from playit.gg.">
          <div className="space-y-3">
            <ErrorNote error={err} />
            {status && <Notice tone="success">{status}</Notice>}
            <div className="flex items-center gap-2 text-xs">
              <span className={`w-2 h-2 rounded-full ${hasPlayit ? 'bg-success' : 'bg-muted'}`} />
              <span className="text-muted">{hasPlayit ? 'Playit secret key saved for your account.' : 'No Playit key saved yet.'}</span>
              {hasPlayit && <button className="text-danger ml-auto" onClick={() => act('playit', async () => { await api('/integrations/playit', { method: 'DELETE' }); setStatus('Playit key removed.'); })}>Remove key</button>}
            </div>
            <Field label="Playit agent secret key"><input className="sp-input" type="password" placeholder="Paste secret key" value={secret} onChange={(e) => setSecret(e.target.value)} /></Field>
            <button disabled={!secret || !!busy} className="sp-btn sp-btn-ghost text-xs" onClick={() => act('playit-save', async () => { await api('/integrations/playit', { method: 'POST', body: JSON.stringify({ secretKey: secret }) }); setSecret(''); setStatus('Playit key saved securely.'); })}>Save key</button>
          </div>
        </Card>
        <Card title="Create tunnel" subtitle="A tunnel is created through the Playit API with your saved key.">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Name"><input className="sp-input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Local port"><input className="sp-input" type="number" value={port} onChange={(e) => setPort(Number(e.target.value))} /></Field>
            <Field label="Protocol">
              <select className="sp-input" value={protocol} onChange={(e) => setProtocol(e.target.value)}>
                <option value="tcp">TCP</option><option value="udp">UDP</option><option value="both">TCP + UDP</option>
              </select>
            </Field>
            <div className="flex items-end"><button disabled={!hasPlayit || !!busy} className="sp-btn sp-btn-primary text-xs w-full" onClick={() => act('tunnel', async () => { await api(`/servers/${id}/tunnels`, { method: 'POST', body: JSON.stringify({ name, localPort: port, protocol }) }); setStatus('Tunnel created.'); })}>Create tunnel</button></div>
          </div>
          {!hasPlayit && <div className="mt-2 text-[11px] text-muted">Save a Playit key first.</div>}
        </Card>
        <Card title="Active tunnels">
          {tunnels === null ? <Spinner /> : tunnels.length === 0 ? <Empty title="No tunnels" hint="Create a Playit tunnel to get a public hostname." icon="⇌" /> : (
            <div className="space-y-2">
              {tunnels.map((t) => (
                <div key={t.id} className="sp-card-2 p-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold font-mono">{t.hostname}:{t.port}</div>
                    <div className="text-[11px] text-muted">local:{t.localPort} · <span className="capitalize">{t.status}</span> · {t.provider}</div>
                  </div>
                  <button className="text-xs text-danger" onClick={() => act('tunnel-del', async () => { await api(`/tunnels/${t.id}`, { method: 'DELETE' }); setStatus('Tunnel deleted.'); })}>Delete</button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
