'use client';
import { useEffect, useMemo, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminLocationsPage() {
  const [nodes, setNodes] = useState<any[] | null>(null);
  const [newLocation, setNewLocation] = useState('');
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');

  const load = () => api<any[]>('/nodes').then(setNodes).catch((e) => { setErr(e.message); setNodes([]); });
  useEffect(() => { load(); }, []);

  const groups = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const n of nodes ?? []) {
      const key = n.location || 'Unassigned';
      (map[key] ??= []).push(n);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [nodes]);

  async function setLocation(nodeId: string, location: string) {
    setErr(''); setStatus('');
    try { await api(`/nodes/${nodeId}`, { method: 'PATCH', body: JSON.stringify({ location }) }); setStatus('Location updated.'); load(); }
    catch (e: any) { setErr(e.message); }
  }

  async function addLocation() {
    const name = newLocation.trim();
    const first = (nodes ?? []).find((n) => !n.location);
    if (!name) return;
    if (!first) { setErr('All nodes already have a location. Edit an existing node instead.'); return; }
    await setLocation(first.id, name);
    setNewLocation('');
  }

  return (
    <AdminPage>
      <PageHeader title="Locations" subtitle="Organize nodes by geographic region. Locations come from the location field on each node." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card title="Assign a location" className="mb-4">
        <div className="flex flex-wrap gap-2 items-end">
          <div className="w-64"><Field label="New location name"><input className="sp-input" placeholder="Frankfurt, DE" value={newLocation} onChange={(e) => setNewLocation(e.target.value)} /></Field></div>
          <button className="sp-btn sp-btn-primary" disabled={!newLocation.trim()} onClick={addLocation}>Assign to first unassigned node</button>
        </div>
        <div className="mt-2 text-[11px] text-muted">Locations are labels on nodes. A location exists when at least one node uses it.</div>
      </Card>
      {nodes === null ? <Spinner /> : nodes.length === 0 ? <Card><Empty title="No nodes yet" hint="Add a node first." icon="⌖" /></Card> : (
        <div className="grid md:grid-cols-2 gap-4">
          {groups.map(([location, list]) => (
            <Card key={location} title={location} subtitle={`${list.length} node${list.length === 1 ? '' : 's'} · ${list.filter((n) => n.status === 'online').length} online`}>
              <div className="space-y-3">
                {list.map((n) => (
                  <div key={n.id} className="sp-card-2 p-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="font-semibold text-sm">{n.name}</div>
                      <span className={`sp-badge ${n.status === 'online' ? 'sp-badge-success' : n.status === 'maintenance' ? 'sp-badge-warning' : 'sp-badge-danger'}`}>{n.status}</span>
                    </div>
                    <div className="flex gap-2">
                      <input className="sp-input text-xs" placeholder="Location" defaultValue={n.location ?? ''} onBlur={(e) => { if (e.target.value !== (n.location ?? '')) setLocation(n.id, e.target.value); }} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </AdminPage>
  );
}
