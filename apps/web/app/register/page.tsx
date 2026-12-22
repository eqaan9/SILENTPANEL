'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function RegisterPage() {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const router = useRouter();
  const { setToken } = useAuth();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res: any = await api('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, username, password }),
      });
      setToken(res.accessToken);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <form onSubmit={submit} className="bg-surface p-8 rounded-xl w-96 space-y-4">
        <h1 className="text-2xl font-bold text-primary">Register</h1>
        {error && <p className="text-red-400 text-sm">{error}</p>}
        <input className="w-full p-2 rounded bg-background border border-white/10" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="w-full p-2 rounded bg-background border border-white/10" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <input className="w-full p-2 rounded bg-background border border-white/10" type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="w-full bg-primary py-2 rounded text-white">Create account</button>
      </form>
    </div>
  );
}