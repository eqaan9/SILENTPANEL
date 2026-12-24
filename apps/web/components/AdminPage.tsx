'use client';
import AppShell, { useRequireAuth } from './AppShell';

export default function AdminPage({ children }: { children: React.ReactNode }) {
  const { loading, user } = useRequireAuth(true);
  if (loading || !user) return null;
  return <AppShell variant="admin">{children}</AppShell>;
}
