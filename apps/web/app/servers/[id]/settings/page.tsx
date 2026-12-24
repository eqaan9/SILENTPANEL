'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Card, ErrorNote, Field, Notice, Spinner, Toggle } from '@/components/ui';

const PROP_FIELDS: { key: string; label: string; type: 'text' | 'number' | 'select' | 'bool'; options?: string[]; hint?: string }[] = [
  { key: 'motd', label: 'Message of the day', type: 'text', hint: 'Shown in the Minecraft server list.' },
  { key: 'maxPlayers', label: 'Max players', type: 'number' },
  { key: 'difficulty', label: 'Difficulty', type: 'select', options: ['peaceful', 'easy', 'normal', 'hard'] },
  { key: 'gamemode', label: 'Game mode', type: 'select', options: ['survival', 'creative', 'adventure', 'spectator'] },
  { key: 'viewDistance', label: 'View distance', type: 'number' },
  { key: 'simulationDistance', label: 'Simulation distance', type: 'number', hint: 'Optional. Leave empty for the server default.' },
  { key: 'levelName', label: 'Level name', type: 'text' },
  { key: 'levelSeed', label: 'Level seed', type: 'text' },
  { key: 'onlineMode', label: 'Online mode (Mojang auth)', type: 'bool' },
  { key: 'pvp', label: 'PvP', type: 'bool' },
  { key: 'hardcore', label: 'Hardcore', type: 'bool' },
  { key: 'whitelist', label: 'Whitelist', type: 'bool' },
  { key: 'allowNether', label: 'Allow Nether', type: 'bool' },
  { key: 'spawnProtection', label: 'Spawn protection', type: 'number' },
];

export default function SettingsPage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try { setData(await api(`/servers/${id}/settings`)); }
    catch (e: any) { setErr(e.message); }
  };
  useEffect(() => { if (id) load(); }, [id]);

  async function save() {
    setBusy(true); setErr(''); setStatus('');
    try {
      const props: any = {};
      for (const f of PROP_FIELDS) if (data.properties?.[f.key] !== undefined) props[f.key] = data.properties[f.key];
      await api(`/servers/${id}/settings`, { method: 'PATCH', body: JSON.stringify({
        name: data.name, memoryMb: Number(data.memoryMb), cpuLimit: Number(data.cpuLimit), diskMb: Number(data.diskMb),
        startupCmd: data.startupCmd ?? undefined, properties: props,
      }) });
      setStatus('Settings saved. Restart the server to apply startup properties and resource limits.');
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  if (!data) return <Spinner />;
  const set = (key: string, value: any) => setData({ ...data, [key]: value });
  const setProp = (key: string, value: any) => setData({ ...data, properties: { ...data.properties, [key]: value } });

  return (
    <div className="space-y-4">
      <ErrorNote error={err} />
      {status && <Notice tone="success">{status}</Notice>}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="General" subtitle="Server identity and startup limits.">
          <div className="space-y-3">
            <Field label="Server name"><input className="sp-input" value={data.name} onChange={(e) => set('name', e.target.value)} /></Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Memory (MB)"><input className="sp-input" type="number" min={128} step={128} value={data.memoryMb} onChange={(e) => set('memoryMb', +e.target.value)} /></Field>
              <Field label="CPU cores"><input className="sp-input" type="number" min={0.1} step={0.5} value={data.cpuLimit} onChange={(e) => set('cpuLimit', +e.target.value)} /></Field>
              <Field label="Disk (MB)"><input className="sp-input" type="number" min={128} step={512} value={data.diskMb} onChange={(e) => set('diskMb', +e.target.value)} /></Field>
            </div>
            <Field label="Custom startup command (optional)" hint="Stored as metadata. The itzg image startup flags are controlled by the fields above.">
              <input className="sp-input font-mono text-xs" value={data.startupCmd ?? ''} onChange={(e) => set('startupCmd', e.target.value)} placeholder="java -Xms... -jar server.jar nogui" />
            </Field>
            <div className="text-[11px] text-muted">Software: {data.software} {data.version} · Java {data.javaVersion}</div>
          </div>
        </Card>
        <Card title="Minecraft server.properties" subtitle="Mapped to itzg/minecraft-server environment variables when the container is created or restarted.">
          <div className="space-y-3">
            {PROP_FIELDS.map((f) => (
              <div key={f.key}>
                {f.type === 'bool' ? (
                  <Toggle checked={Boolean(data.properties?.[f.key])} onChange={(v) => setProp(f.key, v)} label={f.label} />
                ) : f.type === 'select' ? (
                  <Field label={f.label} hint={f.hint}>
                    <select className="sp-input" value={data.properties?.[f.key] ?? ''} onChange={(e) => setProp(f.key, e.target.value)}>
                      {f.options!.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Field>
                ) : (
                  <Field label={f.label} hint={f.hint}>
                    <input className="sp-input" type={f.type} value={data.properties?.[f.key] ?? ''} onChange={(e) => setProp(f.key, f.type === 'number' ? (e.target.value === '' ? undefined : Number(e.target.value)) : e.target.value)} />
                  </Field>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={busy} className="sp-btn sp-btn-primary">{busy ? 'Saving…' : 'Save settings'}</button>
        <span className="text-[11px] text-muted">Changes to properties and limits take effect on the next restart.</span>
      </div>
    </div>
  );
}
