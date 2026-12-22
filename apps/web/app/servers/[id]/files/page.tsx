'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

interface Entry { name: string; path: string; isDir: boolean; size: number; }

export default function FilesPage() {
  const params = useParams();
  const id = params?.id as string;
  const { token } = useAuth();
  const [path, setPath] = useState('/');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [content, setContent] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const load = async (p: string) => {
    if (!token) return;
    setErr('');
    try {
      const data = await api<Entry[]>(`/servers/${id}/files?path=${encodeURIComponent(p)}`, { headers: { Authorization: `Bearer ${token}` } });
      setEntries(data);
      setPath(p);
    } catch (e: any) { setErr(e.message); }
  };

  useEffect(() => { load('/'); }, [token, id]);

  const openFile = async (p: string) => {
    try {
      const data = await api<{ content: string }>(`/servers/${id}/files/content?path=${encodeURIComponent(p)}`, { headers: { Authorization: `Bearer ${token}` } });
      setEditing(p);
      setContent(data.content);
    } catch (e: any) { setErr(e.message); }
  };

  const save = async () => {
    if (!editing) return;
    await api(`/servers/${id}/files/content?path=${encodeURIComponent(editing)}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ content }),
    });
    setEditing(null);
    load(path);
  };

  const remove = async (p: string) => {
    await api(`/servers/${id}/files?path=${encodeURIComponent(p)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    load(path);
  };

  const mkdir = async () => {
    const name = prompt('Folder name');
    if (!name) return;
    await api(`/servers/${id}/files/mkdir`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ path: `${path.replace(/\/$/, '')}/${name}` }) });
    load(path);
  };

  const rename = async (p: string) => {
    const name = prompt('New name');
    if (!name) return;
    const to = `${path.replace(/\/$/, '')}/${name}`;
    await api(`/servers/${id}/files/rename`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ from: p, to }) });
    load(path);
  };

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
    await fetch(`${apiBase}/servers/${id}/files/upload?path=${encodeURIComponent(path + '/' + file.name)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    load(path);
  };

  const download = async (p: string) => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
    const res = await fetch(`${apiBase}/servers/${id}/files/download?path=${encodeURIComponent(p)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) { setErr(`Download failed: ${res.status}`); return; }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = p.split('/').pop() || 'file';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (editing) {
    return (
      <div className="flex">
        <Sidebar />
        <main className="flex-1 p-8">
          <h1 className="text-2xl font-bold mb-4">Edit {editing}</h1>
          <textarea className="w-full h-96 p-2 rounded bg-surface font-mono text-sm" value={content} onChange={(e) => setContent(e.target.value)} />
          <div className="mt-4 flex gap-2">
            <button className="px-4 py-2 bg-accent rounded" onClick={save}>Save</button>
            <button className="px-4 py-2 bg-surface rounded" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-4">Files — {path}</h1>
        <div className="flex gap-2 mb-4">
          <button className="px-3 py-1 bg-surface rounded" onClick={() => load(path.split('/').slice(0, -1).join('/') || '/')}>Up</button>
          <button className="px-3 py-1 bg-surface rounded" onClick={mkdir}>New Folder</button>
          <label className="px-3 py-1 bg-surface rounded cursor-pointer">Upload<input type="file" className="hidden" onChange={upload} /></label>
        </div>
        {err && <p className="text-red-400">{err}</p>}
        <div className="space-y-1">
          {entries.map((e) => (
            <div key={e.path} className="flex justify-between bg-surface p-2 rounded">
              <button className="text-left" onClick={() => e.isDir ? load(e.path) : openFile(e.path)}>
                {e.isDir ? '📁' : '📄'} {e.name}
              </button>
              <div className="flex gap-2 text-sm">
                {!e.isDir && <button onClick={() => download(e.path)}>Download</button>}
                <button onClick={() => rename(e.path)}>Rename</button>
                <button onClick={() => remove(e.path)}>Delete</button>
              </div>
            </div>
          ))}
          {entries.length === 0 && <p className="text-foreground/60">Empty directory.</p>}
        </div>
      </main>
    </div>
  );
}