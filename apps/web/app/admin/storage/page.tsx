'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, ErrorNote, Notice, PageHeader, Spinner, Field } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminStoragePage() {
  const [s, setS] = useState<any>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => { api<any>('/admin/settings').then(setS).catch((e) => setErr(e.message)); }, []);

  async function save() {
    setErr(''); setStatus('');
    try { await api('/admin/settings', { method: 'PATCH', body: JSON.stringify({ key: 'storage', value: s.storage }) }); setStatus('Storage preference saved.'); }
    catch (e: any) { setErr(e.message); }
  }

  return (
    <AdminPage>
      <PageHeader title="Storage" subtitle="Where server backups and data are stored." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      {!s ? <Spinner /> : (
        <div className="grid lg:grid-cols-2 gap-4">
          <Card title="Backup storage">
            <div className="space-y-3">
              <Field label="Backup storage preference" hint="Local backups run on the node inside the server data volume.">
                <select className="sp-input" value={s.storage?.backupStorage ?? 'local'} onChange={(e) => setS({ ...s, storage: { ...s.storage, backupStorage: e.target.value } })}>
                  <option value="local">Local (node container volume)</option>
                </select>
              </Field>
              <button className="sp-btn sp-btn-primary" onClick={save}>Save</button>
            </div>
          </Card>
          <Card title="Limitations">
            <Notice tone="warning">S3 and remote backup targets are not implemented yet. Backups are stored on the node in <span className="font-mono">/data/.silentpanel-backups</span> and are available as long as that Docker volume exists. Disk quotas per server are not enforced by the agent; the disk field is an allocation limit shown in the UI.</Notice>
          </Card>
        </div>
      )}
    </AdminPage>
  );
}
