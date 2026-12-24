'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function MonitoringRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace('/admin/monitoring'); }, [router]);
  return <div className="p-8 text-sm text-muted">Opening monitoring…</div>;
}
