'use client';
import { useParams } from 'next/navigation';
import Marketplace from '@/components/Marketplace';

export default function ServerMarketplacePage() {
  const params = useParams();
  return <Marketplace serverId={params.id as string} />;
}
