'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Badge, Card, ErrorNote, Field, Notice, PageHeader, Spinner } from '@/components/ui';
import { api } from '@/lib/api';

const PERMISSION_GROUPS: Record<string, string[]> = {
  Servers: ['servers.read', 'servers.create', 'servers.write', 'servers.delete', 'backups.read', 'backups.write', 'schedules.read', 'schedules.write', 'marketplace.read', 'marketplace.install'],
  Infrastructure: ['nodes.read', 'nodes.write', 'allocations.read', 'allocations.write', 'monitoring.read', 'network.read', 'network.write'],
  Users: ['users.read', 'users.write', 'roles.read', 'roles.write', 'subusers.read', 'subusers.write', 'invitations.read', 'invitations.write', 'audit.read'],
  Network: ['domains.read', 'domains.write', 'dns.read', 'dns.write', 'cloudflare.read', 'cloudflare.write', 'tunnels.read', 'tunnels.write'],
  System: ['settings.read', 'settings.write', 'themes.read', 'themes.write', 'ai.read', 'ai.write', 'logs.read', 'maintenance.write'],
};

export default function AdminRolesPage() {
  const [roles, setRoles] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [newRole, setNewRole] = useState({ name: '', description: '' });
  const [editing, setEditing] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = () => api<any[]>('/admin/roles').then(setRoles).catch((e) => { setErr(e.message); setRoles([]); });
  useEffect(() => { load(); }, []);

  async function savePerms() {
    if (!editing) return;
    setBusy(true); setErr(''); setStatus('');
    try {
      await api(`/admin/roles/${editing.id}/permissions`, { method: 'PUT', body: JSON.stringify({ permissions: editing.permissions }) });
      setStatus(`Permissions saved for ${editing.name}.`);
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  async function createRole() {
    setBusy(true); setErr(''); setStatus('');
    try {
      await api('/admin/roles', { method: 'POST', body: JSON.stringify(newRole) });
      setNewRole({ name: '', description: '' });
      setStatus('Role created.');
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  return (
    <AdminPage>
      <PageHeader title="Roles" subtitle="Roles store permission lists. Only owner and administrator currently pass the admin guard; other roles use the recorded permissions for access decisions in the player area." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card title="Create role" className="mb-4">
        <div className="grid sm:grid-cols-[200px_1fr_auto] gap-2 items-end">
          <Field label="Role name"><input className="sp-input" placeholder="builder" value={newRole.name} onChange={(e) => setNewRole({ ...newRole, name: e.target.value })} /></Field>
          <Field label="Description"><input className="sp-input" placeholder="Can manage servers" value={newRole.description} onChange={(e) => setNewRole({ ...newRole, description: e.target.value })} /></Field>
          <button disabled={busy || !newRole.name.trim()} className="sp-btn sp-btn-primary" onClick={createRole}>Create role</button>
        </div>
      </Card>
      {roles === null ? <Spinner /> : (
        <div className="space-y-3">
          {roles.map((r) => {
            const isEditing = editing?.id === r.id;
            const perms: string[] = isEditing ? editing.permissions : r.permissions;
            const wildcard = perms.includes('*');
            return (
              <Card key={r.id} title={<span className="flex items-center gap-2">{r.name} {r.isSystem && <Badge>system</Badge>} {wildcard && <Badge tone="primary">full access</Badge>}</span>} subtitle={`${r.description || 'No description'} · ${r.users} user(s)`} action={
                <div className="flex gap-2">
                  {!r.isSystem && <button className="text-xs text-danger" onClick={async () => { if (confirm(`Delete role "${r.name}"?`)) { try { await api(`/admin/roles/${r.id}`, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } } }}>Delete</button>}
                  {r.name !== 'owner' && <button className="sp-btn sp-btn-ghost text-xs" onClick={() => setEditing(isEditing ? null : { ...r, permissions: [...r.permissions] })}>{isEditing ? 'Cancel' : 'Edit permissions'}</button>}
                </div>
              }>
                <div className="flex flex-wrap gap-1.5">
                  {wildcard ? <span className="text-xs text-muted">This role has full access to all areas (wildcard *).</span> : (r.permissions.length ? r.permissions.map((p: string) => <span key={p} className="sp-badge">{p}</span>) : <span className="text-xs text-muted">No permissions recorded.</span>)}
                </div>
                {isEditing && r.name !== 'owner' && (
                  <div className="mt-4 pt-4 border-t border-border space-y-4">
                    <div className="flex flex-wrap gap-4">
                      {Object.entries(PERMISSION_GROUPS).map(([group, list]) => (
                        <div key={group} className="min-w-[180px]">
                          <div className="sp-section-title mb-2">{group}</div>
                          <div className="space-y-1.5">
                            {list.map((p) => {
                              const checked = perms.includes('*') || perms.includes(p);
                              return (
                                <label key={p} className="flex items-center gap-2 text-xs cursor-pointer">
                                  <input type="checkbox" checked={checked} onChange={(e) => {
                                    let next = [...perms];
                                    if (e.target.checked) next.push(p); else next = next.filter((x) => x !== p && x !== '*');
                                    setEditing({ ...editing, permissions: [...new Set(next)] });
                                  }} />
                                  <span className="font-mono">{p}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button className="sp-btn sp-btn-primary" disabled={busy} onClick={savePerms}>{busy ? 'Saving…' : 'Save permissions'}</button>
                      <button className="sp-btn sp-btn-ghost" onClick={() => setEditing({ ...editing, permissions: ['*'] })}>Grant full access</button>
                      <button className="sp-btn sp-btn-ghost" onClick={() => setEditing({ ...editing, permissions: [] })}>Clear</button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </AdminPage>
  );
}
