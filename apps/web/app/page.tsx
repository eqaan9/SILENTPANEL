'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { LogoMark } from '@/components/Logo';

export default function HomePage() {
  const { token, user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (loading) return;
    if (!token || !user) router.replace('/login');
    else if (user.role === 'owner' || user.role === 'administrator') router.replace('/admin');
    else router.replace('/dashboard');
  }, [loading, token, user, router]);
  return (
    <div className="sp-env min-h-screen grid place-items-center">
      <div className="text-center">
        <LogoMark size={48} className="mx-auto mb-3" />
        <div className="text-sm text-muted">Loading SILENTPANEL…</div>
      </div>
    </div>
  );
}
