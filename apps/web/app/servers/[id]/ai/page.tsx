'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Card, ErrorNote, Notice, Spinner } from '@/components/ui';

export default function ServerAiPage() {
  const params = useParams();
  const id = params.id as string;
  const [status, setStatus] = useState<any>(null);
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([
    { role: 'assistant', text: 'Ask me about this server. I can read its state, limits and recent usage, and suggest console commands. I never execute commands myself.' },
  ]);
  const [message, setMessage] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<any>('/ai/status').then(setStatus).catch(() => {}); }, []);

  async function send() {
    if (!message.trim() || busy) return;
    setErr(''); setBusy(true);
    const text = message.trim();
    setMessages((m) => [...m, { role: 'user', text }]);
    setMessage('');
    try {
      const res = await api<{ reply: string }>('/ai/chat', { method: 'POST', body: JSON.stringify({ message: text, serverId: id }) });
      setMessages((m) => [...m, { role: 'assistant', text: res.reply }]);
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  if (!status) return <Spinner />;
  return (
    <div className="space-y-3">
      {!status.configured && <Notice tone="warning">AI is not configured. Set <span className="font-mono">{status.envKeyName}</span> on the API server. Provider: {status.provider}.</Notice>}
      <Card title="Server AI assistant" subtitle={`${status.provider} · ${status.model} · context: this server`}>
        <div className="space-y-3 max-h-[420px] overflow-y-auto mb-3">
          {messages.map((m, i) => (
            <div key={i} className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ${m.role === 'user' ? 'ml-auto bg-primary/20 border border-primary/30' : 'bg-surface2 border border-border'}`}>{m.text}</div>
          ))}
          {busy && <div className="text-xs text-muted">Thinking…</div>}
        </div>
        <ErrorNote error={err} />
        <div className="flex gap-2 mt-3">
          <textarea className="sp-input resize-none" rows={2} placeholder="e.g. Suggest settings to reduce lag on this server" value={message} onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <button onClick={send} disabled={busy || !message.trim()} className="sp-btn sp-btn-accent">Send</button>
        </div>
      </Card>
    </div>
  );
}
