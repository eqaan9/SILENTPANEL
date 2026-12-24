'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api, apiBase, fmtBytes, fmtDate } from '@/lib/api';
import { Card, Empty, ErrorNote, Notice, Spinner } from '@/components/ui';

interface Entry { name: string; path: string; isDir: boolean; size: number; modified?: number; }

export default function FilesPage() {
  const params = useParams();
  const id = params?.id as string;
  const [path, setPath] = useState('/');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [content, setContent] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [newName, setNewName] = useState('');

  const load = async (p: string) => {
    setErr(''); setEntries(null);
    try {
      const data = await api<Entry[]>(`/servers/${id}/files?path=${encodeURIComponent(p)}`);
      setEntries(data);
      setPath(p);
      setNewName('');
    } catch (e: any) { setErr(e.message); setEntries([]); }
  };

  useEffect(() => { if (id) load('/'); }, [id]);

  const openFile = async (p: string) => {
    setErr('');
    try {
      const data = await api<{ content: string }>(`/servers/${id}/files/content?path=${encodeURIComponent(p)}`);
      setEditing(p);
      setContent(data.content);
    } catch (e: any) { setErr(e.message); }
  };

  const save = async () => {
    if (!editing) return;
    setBusy('save'); setErr('');
    try {
      await api(`/servers/${id}/files/content?path=${encodeURIComponent(editing)}`, { method: 'PUT', body: JSON.stringify({ content }) });
      setEditing(null); load(path);
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  };

  async function run(label: string, fn: () => Promise<any>) {
    setBusy(label); setErr('');
    try { await fn(); } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  const mkdir = () => newName && run('mkdir', async () => {
    await api(`/servers/${id}/files/mkdir`, { method: 'POST', body: JSON.stringify({ path: `${path.replace(/\/$/, '')}/${newName}` }) });
    await load(path);
  });

  const rename = (p: string) => {
    const name = prompt('New name for this item', p.split('/').pop() ?? '');
    if (!name) return;
    run('rename', async () => {
      await api(`/servers/${id}/files/rename`, { method: 'POST', body: JSON.stringify({ from: p, to: `${path.replace(/\/$/, '')}/${name}` }) });
      await load(path);
    });
  };

  const remove = (p: string) => {
    if (!confirm(`Delete ${p}? This cannot be undone.`)) return;
    run('delete', async () => {
      await api(`/servers/${id}/files?path=${encodeURIComponent(p)}`, { method: 'DELETE' });
      await load(path);
    });
  };

  const upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    run('upload', async () => {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${apiBase()}/servers/${id}/files/upload?path=${encodeURIComponent(path.replace(/\/$/, '') + '/' + file.name)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('sp_token')}` },
        body: fd,
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.message || `Upload failed (${res.status})`); }
      await load(path);
    });
  };

  const download = async (p: string) => {
    setErr('');
    try {
      const res = await fetch(`${apiBase()}/servers/${id}/files/download?path=${encodeURIComponent(p)}`, { headers: { Authorization: `Bearer ${localStorage.getItem('sp_token')}` } });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = p.split('/').pop() || 'file'; a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) { setErr(e.message); }
  };

  const crumbs = path.split('/').filter(Boolean);
  const parent = '/' + crumbs.slice(0, -1).join('/');

  if (editing) {
    return (
      <Card title={`Editing ${editing}`} subtitle="Paths are relative to the server /data directory." action={<button className="sp-btn sp-btn-ghost text-xs" onClick={() => setEditing(null)}>Close</button>}>
        <ErrorNote error={err} />
        <textarea className="sp-input font-mono text-xs h-[420px] mt-2" value={content} onChange={(e) => setContent(e.target.value)} spellCheck={false} />
        <div className="flex flex-wrap gap-2 mt-3">
          <button className="sp-btn sp-btn-primary" disabled={busy === 'save'} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save file'}</button>
          <button className="sp-btn sp-btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
          <span className="text-[11px] text-muted self-center">{new Blob([content]).size} bytes</span>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button className="sp-btn sp-btn-ghost text-xs" disabled={path === '/'} onClick={() => load(parent)}>↑ Up</button>
        <div className="flex items-center gap-1 text-xs text-muted font-mono bg-surface border border-border rounded-lg px-3 py-2 overflow-x-auto max-w-full">
          <button onClick={() => load('/')} className="hover:text-foreground">/</button>
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1">
              <button onClick={() => load('/' + crumbs.slice(0, i + 1).join('/'))} className="hover:text-foreground">{c}</button>
              {i < crumbs.length - 1 && <span className="opacity-40">/</span>}
            </span>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className="sp-input max-w-[200px]" placeholder="New folder or file name" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button className="sp-btn sp-btn-ghost text-xs" disabled={!newName || !!busy} onClick={mkdir}>+ New folder</button>
        <label className="sp-btn sp-btn-ghost text-xs cursor-pointer">Upload file<input type="file" className="hidden" onChange={upload} /></label>
        <button className="sp-btn sp-btn-ghost text-xs" onClick={() => load(path)}>Refresh</button>
        {busy && <span className="text-[11px] text-muted">{busy}…</span>}
      </div>
      <ErrorNote error={err} />
      <Card>
        {entries === null ? <Spinner /> : entries.length === 0 ? (
          <Empty title="Empty directory" hint={path === '/' ? 'Start the server once to generate files, or upload your own.' : 'This folder has no files.'} icon="▤" />
        ) : (
          <div className="divide-y divide-border/60">
            {entries.slice().sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name)).map((e) => (
              <div key={e.path} className="flex items-center justify-between gap-3 py-2.5 px-1 hover:bg-surface2/50 rounded">
                <button className="flex items-center gap-2.5 text-left min-w-0" onClick={() => e.isDir ? load(e.path) : openFile(e.path)}>
                  <span className="text-base">{e.isDir ? '📁' : /\.(jar|zip|gz)$/i.test(e.name) ? '📦' : /\.(yml|yaml|json|properties|txt|conf|log|sh)$/i.test(e.name) ? '📝' : '📄'}</span>
                  <span className="text-sm truncate">{e.name}</span>
                </button>
                <div className="flex items-center gap-3 text-[11px] text-muted shrink-0">
                  <span className="hidden sm:inline tabular-nums">{e.isDir ? 'folder' : fmtBytes(e.size)}</span>
                  {e.modified ? <span className="hidden md:inline">{fmtDate(new Date(e.modified * 1000))}</span> : null}
                  {!e.isDir && <button className="hover:text-foreground" onClick={() => download(e.path)}>Download</button>}
                  <button className="hover:text-foreground" onClick={() => rename(e.path)}>Rename</button>
                  <button className="hover:text-danger text-danger/80" onClick={() => remove(e.path)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Notice>File operations run inside the server container and are limited to <span className="font-mono">/data</span>. The server container must exist (start the server once).</Notice>
    </div>
  );
}
