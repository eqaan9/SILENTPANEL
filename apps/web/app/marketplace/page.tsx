'use client';
import AppShell, { useRequireAuth } from '@/components/AppShell';
import Marketplace from '@/components/Marketplace';
import { PageHeader } from '@/components/ui';

export default function MarketplacePage() {
  const { loading } = useRequireAuth();
  if (loading) return null;
  return (
    <AppShell variant="player">
      <PageHeader title="Marketplace" subtitle="Install plugins and mods from Modrinth and CurseForge directly onto your server." />
      <Marketplace allowServerSelect />
    </AppShell>
  );
}
