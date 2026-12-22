'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function BillingPage() {
  const { token } = useAuth();
  const [status, setStatus] = useState<any>(null);

  useEffect(() => {
    if (!token) return;
    api<any>('/billing/status', { headers: { Authorization: `Bearer ${token}` } }).then(setStatus).catch(() => {});
  }, [token]);

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Billing</h1>
        {status && (
          <div className="bg-surface p-4 rounded-xl">
            <div>Configured: {String(status.configured)}</div>
            <div>Provider: {status.provider ?? 'none'}</div>
          </div>
        )}
      </main>
    </div>
  );
}