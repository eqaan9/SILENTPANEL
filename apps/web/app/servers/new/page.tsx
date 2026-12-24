'use client';
import AppShell, { useRequireAuth } from '@/components/AppShell';
import CreateServerWizard from '@/components/CreateServerWizard';
import { PageHeader } from '@/components/ui';

export default function NewServerPage() {
  const { loading, isAdmin } = useRequireAuth();
  if (loading) return null;
  return (
    <AppShell variant={isAdmin ? 'admin' : 'player'}>
      <PageHeader title="Create a Minecraft Server" subtitle="Configure software, pick a node, and set resource limits." />
      <CreateServerWizard />
    </AppShell>
  );
}
