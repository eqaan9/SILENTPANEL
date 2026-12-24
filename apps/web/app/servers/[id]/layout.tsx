import PlayerShell from '@/components/PlayerShell';

export default function ServerLayout({ children }: { children: React.ReactNode }) {
  return <PlayerShell>{children}</PlayerShell>;
}
