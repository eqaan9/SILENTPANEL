'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api, fmtDate } from '@/lib/api';
import { Card, Empty, ErrorNote, Field, Notice, Spinner, Table } from '@/components/ui';

export default function SchedulesPage() {
  const params = useParams();
  const id = params.id as string;
  const [schedules, setSchedules] = useState<any[] | null>(null);
  const [form, setForm] = useState({ name: '', cron: '0 4 * * *', action: 'backup', command: '' });
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState('');

  const load = async () => {
    try { setSchedules(await api<any[]>(`/servers/${id}/schedules`)); }
    catch (e: any) { setErr(e.message); setSchedules([]); }
  };
  useEffect(() => { if (id) load(); }, [id]);

  async function act(label: string, fn: () => Promise<any>) {
    setBusy(label); setErr(''); setStatus('');
    try { await fn(); } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); await load(); }
  }

  const create = () => act('create', async () => {
    if (form.action === 'command' && !form.command.trim()) throw new Error('Command is required');
    await api(`/servers/${id}/schedules`, { method: 'POST', body: JSON.stringify({
      name: form.name || `${form.action} schedule`, cron: form.cron, action: form.action,
      ...(form.action === 'command' ? { payload: { command: form.command } } : {}),
    }) });
    setForm({ ...form, name: '', command: '' });
    setStatus('Schedule created.');
  });

  return (
    <div className="space-y-4">
      <Card title="New schedule" subtitle="Cron format: minute hour day month weekday (UTC). Schedules run every minute on the API server.">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end">
          <Field label="Name"><input className="sp-input" placeholder="Nightly backup" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Cron (UTC)"><input className="sp-input font-mono" value={form.cron} onChange={(e) => setForm({ ...form, cron: e.target.value })} /></Field>
          <Field label="Action">
            <select className="sp-input" value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })}>
              <option value="backup">Backup</option><option value="restart">Restart</option><option value="start">Start</option><option value="stop">Stop</option><option value="command">Console command</option>
            </select>
          </Field>
          {form.action === 'command' && <Field label="Console command"><input className="sp-input font-mono" placeholder="say Backing up soon" value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} /></Field>}
          <button className="sp-btn sp-btn-primary" disabled={!!busy} onClick={create}>{busy === 'create' ? 'Saving…' : 'Create schedule'}</button>
        </div>
        <div className="mt-3 space-y-2">
          <ErrorNote error={err} />
          {status && <Notice tone="success">{status}</Notice>}
        </div>
      </Card>
      <Card title="Schedules">
        {schedules === null ? <Spinner /> : schedules.length === 0 ? <Empty title="No schedules yet" hint="Automate backups, restarts and console commands." icon="⏱" /> : (
          <Table headers={['Name', 'Cron', 'Action', 'Next run', 'Last run', 'Enabled', 'Actions']}>
            {schedules.map((s) => (
              <tr key={s.id}>
                <td className="font-medium">{s.name}</td>
                <td className="font-mono text-xs">{s.cron}</td>
                <td>{s.action}{s.payload?.command ? <div className="text-[10px] text-muted font-mono truncate max-w-[150px]">{s.payload.command}</div> : null}</td>
                <td className="text-muted text-xs">{fmtDate(s.nextRun)}</td>
                <td className="text-muted text-xs">{fmtDate(s.lastRun)}</td>
                <td><button className={`sp-badge ${s.enabled ? 'sp-badge-success' : ''}`} onClick={() => act('toggle', () => api(`/schedules/${s.id}`, { method: 'PATCH', body: JSON.stringify({ enabled: !s.enabled }) }))}>{s.enabled ? 'enabled' : 'disabled'}</button></td>
                <td>
                  <div className="flex gap-2 text-[11px]">
                    <button className="sp-link" disabled={!!busy} onClick={() => act('run', async () => { const r = await api(`/schedules/${s.id}/run`, { method: 'POST' }); setStatus(`Run ${r.status}: ${r.output || 'no output'}`); })}>Run now</button>
                    <button className="text-danger" disabled={!!busy} onClick={() => confirm(`Delete schedule "${s.name}"?`) && act('del', () => api(`/schedules/${s.id}`, { method: 'DELETE' }))}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
