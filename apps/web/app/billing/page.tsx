'use client';
import { useEffect, useState } from 'react';
import AppShell, { useRequireAuth } from '@/components/AppShell';
import { Card, Notice, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';

export default function BillingPage() {
  const { loading } = useRequireAuth();
  const [status, setStatus] = useState<any>(null);
  useEffect(() => { api<any>('/billing/status').then(setStatus).catch(() => {}); }, []);
  if (loading) return null;
  return (
    <AppShell variant="player">
      <PageHeader title="Billing" subtitle="Plan and billing information." />
      <Card>
        <Notice tone="warning">Billing is not active on this installation. No payment provider is connected and no charges are made. The status endpoint currently returns the raw billing state: <span className="font-mono">{status ? JSON.stringify(status) : 'unavailable'}</span>.</Notice>
      </Card>
    </AppShell>
  );
}
