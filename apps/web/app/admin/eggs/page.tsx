'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';

const ENV_MAP: [string, string][] = [
  ['EULA', 'Accepted automatically (EULA=TRUE)'],
  ['TYPE', 'Template id mapped to itzg type'],
  ['VERSION', 'Selected Minecraft version'],
  ['MEMORY', 'Server memory limit'],
  ['ENABLE_RCON', 'Always TRUE for console commands'],
  ['RCON_PASSWORD', 'Random secret per server, stored in server settings'],
  ['MOTD / MAX_PLAYERS / DIFFICULTY / GAMEMODE', 'From server.properties settings'],
  ['ONLINE_MODE / PVP / HARDCORE / WHITELIST', 'From server.properties settings'],
  ['VIEW_DISTANCE / SIMULATION_DISTANCE / LEVEL / SEED', 'From server.properties settings'],
];

export default function AdminEggsPage() {
  const [software, setSoftware] = useState<any[] | null>(null);
  useEffect(() => { api<any[]>('/minecraft/software').then(setSoftware).catch(() => setSoftware([])); }, []);
  return (
    <AdminPage>
      <PageHeader title="Eggs" subtitle="How SILENTPANEL configures server containers from each software definition." />
      {software === null ? <Spinner /> : (
        <>
          <Card title="Container definition" subtitle="All Minecraft servers run the itzg/minecraft-server image with a persistent /data volume." className="mb-4">
            <Table headers={['Variable', 'Purpose']}>
              {ENV_MAP.map(([k, v]) => <tr key={k}><td className="font-mono text-xs">{k}</td><td className="text-muted">{v}</td></tr>)}
            </Table>
          </Card>
          <Card title="Software eggs">
            <Table headers={['Egg', 'Type env', 'Notes']}>
              {(software ?? []).map((s) => (
                <tr key={s.id}>
                  <td className="font-medium">{s.name}</td>
                  <td className="font-mono text-xs">{s.id.toUpperCase()}</td>
                  <td className="text-muted">{s.description}</td>
                </tr>
              ))}
            </Table>
          </Card>
          <div className="mt-4"><Notice tone="warning">Egg editing, custom startup scripts and variable templates are not available yet. The table above reflects the real container configuration code.</Notice></div>
        </>
      )}
    </AdminPage>
  );
}
