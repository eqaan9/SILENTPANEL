'use client';
import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';

export default function ServerIndex() {
  const params = useParams();
  const router = useRouter();
  useEffect(() => {
    if (params?.id) router.replace(`/servers/${params.id}/console`);
  }, [params, router]);
  return <div className="text-sm text-muted py-8">Opening console…</div>;
}
