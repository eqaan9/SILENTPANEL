'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, ErrorNote, Field, Notice, Spinner } from './ui';
import { api } from '@/lib/api';

export default function CreateServerWizard() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState(false);
  const [nodes, setNodes] = useState<any[] | null>(null);
  const [software, setSoftware] = useState<any[]>([]);
  const [javaVersions, setJavaVersions] = useState<any[]>([]);
  const [versions, setVersions] = useState<string[]>([]);
  const [allocations, setAllocations] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [step, setStep] = useState(1);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', nodeId: '', software: 'paper', version: '', javaVersion: '21', memoryMb: 2048, cpuLimit: 2, diskMb: 20480, allocationId: '', ownerId: '' });

  useEffect(() => {
    api<any>('/auth/me').then((me) => {
      const admin = me.role === 'owner' || me.role === 'administrator';
      setIsAdmin(admin);
      if (admin) api<any[]>('/admin/users').then(setUsers).catch(() => {});
    }).catch(() => {});
    api<any[]>('/nodes').then((n) => setNodes(n.filter((x) => !x.maintenance))).catch(() => setNodes([]));
    api<any[]>('/minecraft/software').then(setSoftware).catch(() => {});
    api<any[]>('/minecraft/java-versions').then(setJavaVersions).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setVersions([]);
    api<string[]>(`/minecraft/versions?software=${encodeURIComponent(form.software)}`)
      .then((v) => { if (cancelled) return; setVersions(v); setForm((f) => ({ ...f, version: v.includes(f.version) ? f.version : (v[0] ?? '') })); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [form.software]);

  useEffect(() => {
    if (!form.nodeId || !isAdmin) { setAllocations([]); return; }
    api<any[]>(`/allocations?nodeId=${encodeURIComponent(form.nodeId)}&assigned=false`)
      .then((a) => { setAllocations(a); setForm((f) => ({ ...f, allocationId: a.some((x) => x.id === f.allocationId) ? f.allocationId : (a[0]?.id ?? '') })); })
      .catch(() => setAllocations([]));
  }, [form.nodeId, isAdmin]);

  const selectedNode = useMemo(() => (nodes ?? []).find((n) => n.id === form.nodeId), [nodes, form.nodeId]);
  const selectedSoftware = useMemo(() => software.find((s) => s.id === form.software), [software, form.software]);
  const canNext = step === 1 ? Boolean(form.software && form.version && form.javaVersion) : step === 2 ? Boolean(form.nodeId) : Boolean(form.name.trim().length >= 2);

  async function submit() {
    setErr(''); setBusy(true);
    try {
      const created = await api<any>('/servers', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(), nodeId: form.nodeId, software: form.software, version: form.version, javaVersion: form.javaVersion,
          memoryMb: Number(form.memoryMb), cpuLimit: Number(form.cpuLimit), diskMb: Number(form.diskMb),
          ...(isAdmin && form.allocationId ? { allocationId: form.allocationId } : {}),
          ...(isAdmin && form.ownerId ? { ownerId: form.ownerId } : {}),
        }),
      });
      router.push(`/servers/${created.id}/console`);
    } catch (e: any) { setErr(e.message || 'Failed to create server'); }
    finally { setBusy(false); }
  }

  if (nodes === null) return <Spinner label="Loading nodes and templates…" />;

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-4">
      <Card>
        <div className="flex items-center gap-2 mb-5 text-xs overflow-x-auto">
          {[['1', 'Software'], ['2', 'Node & location'], ['3', 'Resources']].map(([n, label]) => (
            <button key={n} type="button" onClick={() => setStep(Number(n))} className={`flex items-center gap-2 px-2 py-1 rounded-lg whitespace-nowrap ${step === Number(n) ? 'bg-primary/20 text-foreground' : 'text-muted'}`}>
              <span className={`w-5 h-5 rounded-full grid place-items-center text-[10px] font-bold ${step >= Number(n) ? 'bg-primary text-white' : 'bg-surface2'}`}>{n}</span>{label}
            </button>
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <span className="sp-label">Server software</span>
              <div className="grid sm:grid-cols-2 gap-2">
                {software.map((s) => (
                  <button key={s.id} type="button" onClick={() => setForm({ ...form, software: s.id })} className={`text-left px-3 py-2.5 rounded-lg border ${form.software === s.id ? 'border-primary bg-primary/15' : 'border-border hover:border-primary/40'}`}>
                    <div className="text-sm font-semibold">{s.name}</div>
                    <div className="text-[11px] text-muted">{s.description}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Minecraft version">
                <select className="sp-input" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })}>
                  {versions.length === 0 && <option value="">Loading versions…</option>}
                  {versions.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </Field>
              <Field label="Java version">
                <select className="sp-input" value={form.javaVersion} onChange={(e) => setForm({ ...form, javaVersion: e.target.value })}>
                  {javaVersions.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                </select>
              </Field>
            </div>
            <Notice>Server files are stored in a persistent Docker volume <span className="font-mono">sp-data-&lt;serverId&gt;</span> on the node.</Notice>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <span className="sp-label">Node</span>
              {nodes.length === 0 ? <Notice tone="warning">No nodes are available. Enroll a node from Admin → Infrastructure → Nodes first.</Notice> : (
                <div className="grid sm:grid-cols-2 gap-2">
                  {nodes.map((n) => {
                    const online = n.status === 'online';
                    return (
                      <button key={n.id} type="button" disabled={!online} onClick={() => setForm({ ...form, nodeId: n.id })} className={`text-left px-3 py-2.5 rounded-lg border disabled:opacity-50 ${form.nodeId === n.id ? 'border-primary bg-primary/15' : 'border-border hover:border-primary/40'}`}>
                        <div className="flex items-center justify-between"><div className="text-sm font-semibold">{n.name}</div><span className={`sp-badge ${online ? 'sp-badge-success' : 'sp-badge-danger'}`}>{n.status}</span></div>
                        <div className="text-[11px] text-muted mt-1">{n.location || 'No location'} · {n.publicAddress}</div>
                        <div className="text-[11px] text-muted">{(n.memoryMb ?? 0) > 0 ? `${Math.round(n.memoryMb / 1024)} GB RAM · ` : ''}{(n.cpuCores ?? 0) > 0 ? `${n.cpuCores} cores · ` : ''}{n._count?.servers ?? 0} servers</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {selectedNode && (selectedNode.cpuCores > 0 || selectedNode.memoryMb > 0) && (
              <Notice>Node capacity: {selectedNode.cpuCores || '—'} CPU cores, {selectedNode.memoryMb ? `${Math.round(selectedNode.memoryMb / 1024)} GB` : '—'} RAM, {selectedNode.diskMb ? `${Math.round(selectedNode.diskMb / 1024)} GB` : '—'} disk.</Notice>
            )}
            {isAdmin && form.nodeId && (
              <Field label="Primary allocation" hint="Optional. If empty, the first free port is picked automatically.">
                <select className="sp-input" value={form.allocationId} onChange={(e) => setForm({ ...form, allocationId: e.target.value })}>
                  <option value="">Auto-select a free allocation</option>
                  {allocations.map((a) => <option key={a.id} value={a.id}>{a.ip}:{a.port}{a.alias ? ` (${a.alias})` : ''}</option>)}
                </select>
              </Field>
            )}
            {isAdmin && (
              <Field label="Owner" hint="Leave empty to own the server yourself.">
                <select className="sp-input" value={form.ownerId} onChange={(e) => setForm({ ...form, ownerId: e.target.value })}>
                  <option value="">Me (admin)</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.username} ({u.email})</option>)}
                </select>
              </Field>
            )}
            {!selectedNode && <Notice tone="warning">Select an online node to continue. Offline nodes cannot receive new containers.</Notice>}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <Field label="Server name">
              <input className="sp-input" placeholder="My Survival Server" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Memory (MB)"><input className="sp-input" type="number" min={128} step={128} value={form.memoryMb} onChange={(e) => setForm({ ...form, memoryMb: +e.target.value })} /></Field>
              <Field label="CPU limit (cores)"><input className="sp-input" type="number" min={0.1} step={0.5} value={form.cpuLimit} onChange={(e) => setForm({ ...form, cpuLimit: +e.target.value })} /></Field>
              <Field label="Disk (MB)"><input className="sp-input" type="number" min={128} step={512} value={form.diskMb} onChange={(e) => setForm({ ...form, diskMb: +e.target.value })} /></Field>
            </div>
            <ErrorNote error={err} />
            {err && <Notice tone="warning">If the node agent rejects the container, the server row is rolled back and the allocation stays free.</Notice>}
          </div>
        )}

        <div className="flex items-center justify-between mt-6 pt-4 border-t border-border">
          <button type="button" className="sp-btn sp-btn-ghost" disabled={step === 1} onClick={() => setStep(step - 1)}>Back</button>
          {step < 3 ? (
            <button type="button" className="sp-btn sp-btn-primary" disabled={!canNext} onClick={() => { setErr(''); setStep(step + 1); }}>Continue</button>
          ) : (
            <button type="button" className="sp-btn sp-btn-primary" disabled={busy || !canNext || !selectedNode} onClick={submit}>{busy ? 'Creating on node…' : 'Create server'}</button>
          )}
        </div>
      </Card>

      <div className="space-y-4">
        <Card title="Summary">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Software</dt><dd>{selectedSoftware?.name ?? form.software}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Version</dt><dd>{form.version || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Java</dt><dd>{form.javaVersion}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Node</dt><dd>{selectedNode?.name ?? '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Memory</dt><dd>{form.memoryMb} MB</dd></div>
            <div className="flex justify-between"><dt className="text-muted">CPU</dt><dd>{form.cpuLimit} cores</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Disk</dt><dd>{form.diskMb} MB</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Name</dt><dd className="truncate max-w-[150px]">{form.name || '—'}</dd></div>
          </dl>
        </Card>
        <Notice>The node agent must confirm the container creation before the server is saved.</Notice>
      </div>
    </div>
  );
}
