'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, ErrorNote, Notice, PageHeader, Spinner, Stat } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminDatabasePage() {
  const [health, setHealth] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<any>('/admin/system/health').then(setHealth).catch((e) => setErr(e.message)); }, []);
  return (
    <AdminPage>
      <PageHeader title="Database" subtitle="PostgreSQL connection status and migration policy." />
      <ErrorNote error={err} />
      {!health ? <Spinner /> : (
        <>
          <div className="grid sm:grid-cols-3 gap-3 mb-4">
            <Stat label="Connection" value={health.database?.ok ? 'Healthy' : 'Unreachable'} tone={health.database?.ok ? 'success' : 'danger'} />
            <Stat label="Database" value="PostgreSQL" hint="Managed with Prisma" />
            <Stat label="Migrations" value="Safe deploy" hint="installer runs prisma migrate deploy" />
          </div>
          <Card title="Safety">
            <div className="space-y-3 text-sm text-muted">
              <p>The installer and updater run <span className="font-mono text-xs">prisma migrate deploy</span> after validating the schema. They never reset the database.</p>
              <p>Backups are taken by the installer before updates (<span className="font-mono text-xs">/var/backups/silentpanel</span>).</p>
              <Notice>Destructive database actions (drop, reset, raw SQL) are intentionally not exposed in the admin UI.</Notice>
            </div>
          </Card>
        </>
      )}
    </AdminPage>
  );
}
