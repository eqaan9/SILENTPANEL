'use client';
import AdminPage from '@/components/AdminPage';
import CreateServerWizard from '@/components/CreateServerWizard';
import { PageHeader } from '@/components/ui';

export default function AdminNewServerPage() {
  return (
    <AdminPage>
      <PageHeader title="Create Server" subtitle="Deploy a new Minecraft server on an online node. Admins can choose the owner and allocation." />
      <CreateServerWizard />
    </AdminPage>
  );
}
