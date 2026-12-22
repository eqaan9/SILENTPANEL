import Link from 'next/link';

export default function Home() {
  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center gap-4">
      <h1 className="text-5xl font-bold text-primary">SILENTPANEL</h1>
      <p className="text-foreground/60">Minecraft hosting platform</p>
      <div className="flex gap-3">
        <Link href="/login" className="bg-primary px-4 py-2 rounded text-white">Login</Link>
        <Link href="/register" className="border border-white/20 px-4 py-2 rounded">Register</Link>
      </div>
    </main>
  );
}