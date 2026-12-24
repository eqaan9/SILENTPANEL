'use client';
import AdminPage from '@/components/AdminPage';
import Marketplace from '@/components/Marketplace';
import { PageHeader } from '@/components/ui';

export default function AdminMarketplacePage() {
  return (
    <AdminPage>
      <PageHeader title="Marketplace" subtitle="Search Modrinth and CurseForge and install plugins or mods onto any server." />
      <Marketplace allowServerSelect />
    </AdminPage>
  );
}
