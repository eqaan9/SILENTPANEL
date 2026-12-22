'use client';
import { useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function AiPage() {
  const { token } = useAuth();
  const [message, setMessage] = useState('');
  const [reply, setReply] = useState('');
  const [err, setErr] = useState('');

  async function send() {
    if (!token || !message.trim()) return;
    setErr('');
    try {
      const res = await api<{ reply: string }>('/ai/chat', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message }),
      });
      setReply(res.reply);
    } catch (e: any) {
      setErr(e.message || 'AI not configured');
    }
  }

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">AI Assistant</h1>
        <textarea className="w-full bg-surface p-3 rounded-xl mb-3" value={message} onChange={(e) => setMessage(e.target.value)} />
        <button onClick={send} className="bg-accent text-white px-4 py-2 rounded-lg mb-4">Send</button>
        {err && <p className="text-red-400">{err}</p>}
        {reply && <div className="bg-surface p-4 rounded-xl whitespace-pre-wrap">{reply}</div>}
      </main>
    </div>
  );
}