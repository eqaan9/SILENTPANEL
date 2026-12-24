'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function NodesRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace('/admin/nodes'); }, [router]);
  return <div className="p-8 text-sm text-muted">Opening node management…</div>;
}
