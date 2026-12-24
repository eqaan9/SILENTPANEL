'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Card, Empty, ErrorNote, Field, Notice, Spinner, Table } from '@/components/ui';

export default function PlayersPage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState('');
  const [target, setTarget] = useState('');
  const [action, setAction] = useState('kick');

  const load = async () => {
    setErr('');
    try { setData(await api(`/servers/${id}/players`)); }
    catch (e: any) { setErr(e.message); setData({ online: 0, max: 0, players: [], state: 'unknown' }); }
  };
  useEffect(() => { if (id) load(); }, [id]);

  async function run() {
    setErr(''); setStatus(''); setBusy('action');
    try {
      const res = await api<{ output: string }>(`/servers/${id}/players/action`, { method: 'POST', body: JSON.stringify({ action, player: target }) });
      setStatus(res.output || 'Command sent to the server console.');
      setTarget('');
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  if (data === null) return <Spinner label="Reading player list from the server…" />;
  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-4">
      <Card title="Online players" subtitle={`Read from the running server with the list command${data.max ? ` · ${data.online}/${data.max}` : ''}`} action={<button className="sp-btn sp-btn-ghost text-xs" onClick={load}>Refresh</button>}>
        <ErrorNote error={err} />
        {data.players?.length ? (
          <Table headers={['Player', 'Actions']}>
            {data.players.map((p: string) => (
              <tr key={p}>
                <td className="font-medium">{p}</td>
                <td>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {(['kick', 'op', 'deop', 'ban', 'whitelist'] as const).map((a) => (
                      <button key={a} className={a === 'kick' || a === 'ban' ? 'text-danger' : 'sp-link'} onClick={() => { setTarget(p); setAction(a); }}>{a === 'whitelist' ? 'whitelist' : a}</button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title={data.state === 'running' ? 'No players online' : 'Server is not running'} hint={data.state === 'running' ? 'The server reported zero online players.' : 'Start the server to read the live player list.'} icon="◉" />
        )}
        {data.raw && data.players?.length === 0 && <div className="text-[11px] text-muted font-mono mt-3">{String(data.raw).slice(0, 200)}</div>}
      </Card>
      <Card title="Run a player action" subtitle="Sent to the server console through RCON.">
        <div className="space-y-3">
          {status && <Notice tone="success">{status}</Notice>}
          <Field label="Action">
            <select className="sp-input" value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="kick">Kick player</option><option value="op">Give operator</option><option value="deop">Remove operator</option>
              <option value="ban">Ban player</option><option value="pardon">Unban player</option><option value="whitelist">Add to whitelist</option><option value="say">Broadcast message</option>
            </select>
          </Field>
          <Field label={action === 'say' ? 'Message' : 'Player name'}>
            <input className="sp-input" value={target} onChange={(e) => setTarget(e.target.value)} placeholder={action === 'say' ? 'Server restarting soon' : 'Steve'} />
          </Field>
          <button disabled={!target.trim() || !!busy || data.state !== 'running'} onClick={run} className="sp-btn sp-btn-primary w-full">{busy ? 'Sending…' : 'Run action'}</button>
          {data.state !== 'running' && <div className="text-[11px] text-muted">The server must be running.</div>}
        </div>
      </Card>
    </div>
  );
}
