'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { useRouter } from 'next/navigation';

export default function NewServerPage() {
  const { token } = useAuth();
  const router = useRouter();
  const [nodes, setNodes] = useState<any[]>([]);
  const [software, setSoftware] = useState<any[]>([]);
  const [javaVersions, setJavaVersions] = useState<any[]>([]);
  const [versions, setVersions] = useState<string[]>([]);
  const [form, setForm] = useState({ name: '', nodeId: '', software: 'paper', version: '', javaVersion: '17', memoryMb: 1024, cpuLimit: 1, diskMb: 10240 });
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!token) return;
    const h = { Authorization: `Bearer ${token}` };
    api<any[]>('/nodes', { headers: h }).then(setNodes).catch(() => {});
    api<any[]>('/minecraft/software', { headers: h }).then(setSoftware).catch(() => {});
    api<any[]>('/minecraft/java-versions', { headers: h }).then(setJavaVersions).catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!token) return;
    api<string[]>(`/minecraft/versions?software=${form.software}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((v) => { setVersions(v); if (!form.version && v.length) setForm((f) => ({ ...f, version: v[0] })); })
      .catch(() => {});
  }, [token, form.software]);

  const submit = async () => {
    setErr('');
    try {
      await api('/servers', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, memoryMb: Number(form.memoryMb), cpuLimit: Number(form.cpuLimit), diskMb: Number(form.diskMb) }),
      });
      router.push('/servers');
    } catch (e: any) {
      setErr(e.message || 'Failed');
    }
  };

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8 max-w-2xl">
        <h1 className="text-2xl font-bold mb-6">Create Server</h1>
        <div className="space-y-4">
          <input className="w-full p-2 rounded bg-surface" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select className="w-full p-2 rounded bg-surface" value={form.nodeId} onChange={(e) => setForm({ ...form, nodeId: e.target.value })}>
            <option value="">Select node</option>
            {nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
          <select className="w-full p-2 rounded bg-surface" value={form.software} onChange={(e) => setForm({ ...form, software: e.target.value })}>
            {software.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className="w-full p-2 rounded bg-surface" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })}>
            {versions.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
          <select className="w-full p-2 rounded bg-surface" value={form.javaVersion} onChange={(e) => setForm({ ...form, javaVersion: e.target.value })}>
            {javaVersions.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
          </select>
          <input className="w-full p-2 rounded bg-surface" type="number" placeholder="Memory MB" value={form.memoryMb} onChange={(e) => setForm({ ...form, memoryMb: +e.target.value })} />
          <input className="w-full p-2 rounded bg-surface" type="number" step="0.1" placeholder="CPU limit" value={form.cpuLimit} onChange={(e) => setForm({ ...form, cpuLimit: +e.target.value })} />
          <input className="w-full p-2 rounded bg-surface" type="number" placeholder="Disk MB" value={form.diskMb} onChange={(e) => setForm({ ...form, diskMb: +e.target.value })} />
          {err && <p className="text-red-400">{err}</p>}
          <button className="px-4 py-2 bg-accent rounded" onClick={submit}>Create</button>
        </div>
      </main>
    </div>
  );
}