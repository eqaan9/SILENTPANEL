'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, ErrorNote, Field, Notice, PageHeader, Spinner, Table, StateBadge } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminMigrationPage() {
  const [servers, setServers] = useState<any[] | null>(null);
  const [sourceId, setSourceId] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api<any[]>('/servers').then(setServers).catch((e) => { setErr(e.message); setServers([]); });
  useEffect(() => { load(); }, []);
  const source = (servers ?? []).find((s) => s.id === sourceId);

  async function clone() {
    if (!sourceId || !name.trim()) return;
    setBusy(true); setErr(''); setStatus('');
    try {
      const created = await api<any>(`/servers/${sourceId}/clone`, { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      setStatus(`Clone created: ${created.name} (${created.id}). It has its own data volume and a new allocation; files are not copied automatically.`);
      setName('');
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  return (
    <AdminPage>
      <PageHeader title="Migration" subtitle="Create a copy of a server configuration on the same node." />
      <div className="grid lg:grid-cols-[1fr_360px] gap-4">
        <Card title="Clone a server configuration" subtitle="Copies software, version, resources and settings. It assigns a free port on the same node and creates a new container on first start.">
          <div className="space-y-3">
            <ErrorNote error={err} />
            {status && <Notice tone="success">{status}</Notice>}
            <Field label="Source server">
              <select className="sp-input" value={sourceId} onChange={(e) => { setSourceId(e.target.value); const s = (servers ?? []).find((x) => x.id === e.target.value); setName(s ? `${s.name} copy` : ''); }}>
                <option value="">Select server</option>
                {(servers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.node?.name})</option>)}
              </select>
            </Field>
            <Field label="New server name"><input className="sp-input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <button className="sp-btn sp-btn-primary" disabled={!sourceId || !name.trim() || busy} onClick={clone}>{busy ? 'Cloning…' : 'Create clone'}</button>
          </div>
        </Card>
        <Card title="Source details">
          {!source ? <div className="text-xs text-muted">Select a server to see its node and resource limits.</div> : (
            <dl className="text-sm space-y-2">
              <div className="flex justify-between"><dt className="text-muted">Node</dt><dd>{source.node?.name}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Software</dt><dd>{source.software} {source.version}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Memory</dt><dd>{source.memoryMb} MB</dd></div>
              <div className="flex justify-between"><dt className="text-muted">CPU</dt><dd>{source.cpuLimit} cores</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Disk</dt><dd>{source.diskMb} MB</dd></div>
              <div className="flex items-center justify-between"><dt className="text-muted">State</dt><dd><StateBadge state={source.state} /></dd></div>
            </dl>
          )}
        </Card>
      </div>
      <div className="mt-4 grid lg:grid-cols-2 gap-4">
        {servers && servers.length > 0 && (
          <Card title="Servers">
            <Table headers={['Server', 'Node', 'State']}>
              {servers.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.node?.name ?? '—'}</td><td><StateBadge state={s.state} /></td></tr>)}
            </Table>
          </Card>
        )}
        <Card title="Transfer limitations">
          <Notice tone="warning">Copying world files between nodes is not implemented yet. A clone starts with an empty data volume. For a full move, back up the source, start the clone on the target node, and restore the backup with an agent transfer that is not yet available — use manual file copy in the meantime.</Notice>
        </Card>
      </div>
    </AdminPage>
  );
}
