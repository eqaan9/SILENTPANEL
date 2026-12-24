'use client';
import AdminPage from '@/components/AdminPage';
import { Card, Notice, PageHeader } from '@/components/ui';

export default function AdminApiPage() {
  const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
  return (
    <AdminPage>
      <PageHeader title="API" subtitle="REST API used by the web panel and available for automation." />
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="REST API">
          <div className="space-y-3 text-sm">
            <div><span className="text-muted text-xs">Base URL</span><pre className="sp-pre sp-card-2 p-3 mt-1">{base}</pre></div>
            <p className="text-muted">Authenticate requests with a JWT from <span className="font-mono text-xs">POST /auth/login</span> in the header <span className="font-mono text-xs">Authorization: Bearer &lt;token&gt;</span>. Tokens expire after 15 minutes; sign in again to get a new token.</p>
            <p className="text-muted">Node agents use HMAC-signed requests (<span className="font-mono text-xs">X-Timestamp</span>, <span className="font-mono text-xs">X-Nonce</span>, <span className="font-mono text-xs">X-Signature</span>) with their enrollment secret.</p>
          </div>
        </Card>
        <Card title="API keys">
          <Notice tone="warning">Long-lived API keys are not implemented yet. The database has an ApiKey model, but there are no endpoints to create or revoke keys. Use the JWT bearer flow for now.</Notice>
        </Card>
      </div>
    </AdminPage>
  );
}
