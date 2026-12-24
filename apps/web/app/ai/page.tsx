'use client';
import { useEffect, useState } from 'react';
import AppShell, { useRequireAuth } from '@/components/AppShell';
import { Card, ErrorNote, Field, Notice, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';

export default function AiPage() {
  const { token, loading } = useRequireAuth();
  const [message, setMessage] = useState('');
  const [serverId, setServerId] = useState('');
  const [servers, setServers] = useState<any[]>([]);
  const [status, setStatus] = useState<any>(null);
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    api<any>('/ai/status').then(setStatus).catch(() => {});
    api<any[]>('/servers').then(setServers).catch(() => {});
  }, [token]);

  async function send() {
    if (!token || !message.trim() || busy) return;
    setErr(''); setBusy(true);
    const text = message.trim();
    setMessages((m) => [...m, { role: 'user', text }]);
    setMessage('');
    try {
      const res = await api<{ reply: string }>('/ai/chat', { method: 'POST', body: JSON.stringify({ message: text, ...(serverId ? { serverId } : {}) }) });
      setMessages((m) => [...m, { role: 'assistant', text: res.reply }]);
    } catch (e: any) {
      setErr(e.message || 'AI not configured');
    } finally { setBusy(false); }
  }

  if (loading) return null;
  return (
    <AppShell variant="player">
      <PageHeader title="AI Assistant" subtitle="Ask about your server. The assistant reads server context but never runs commands for you." />
      {status && !status.configured && (
        <div className="mb-4"><Notice tone="warning">AI is not configured. Set <span className="font-mono">{status.envKeyName}</span> on the API server (provider: {status.provider}). An administrator can change the provider and model in Admin → System → AI.</Notice></div>
      )}
      <Card>
        <div className="grid sm:grid-cols-[240px_1fr] gap-3 mb-4">
          <Field label="Server context (optional)">
            <select className="sp-input" value={serverId} onChange={(e) => setServerId(e.target.value)}>
              <option value="">No server context</option>
              {servers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.state})</option>)}
            </select>
          </Field>
          <Field label="Provider">
            <div className="sp-input flex items-center justify-between"><span>{status ? `${status.provider} · ${status.model}` : 'Loading…'}</span></div>
          </Field>
        </div>
        <div className="space-y-3 min-h-[200px] max-h-[420px] overflow-y-auto mb-3">
          {messages.length === 0 && <div className="text-sm text-muted text-center py-10">Ask anything, for example: “Why does my Paper server lag with 20 players?”</div>}
          {messages.map((m, i) => (
            <div key={i} className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ${m.role === 'user' ? 'ml-auto bg-primary/20 border border-primary/30' : 'bg-surface2 border border-border'}`}>{m.text}</div>
          ))}
          {busy && <div className="text-xs text-muted">Thinking…</div>}
        </div>
        <ErrorNote error={err} />
        <div className="flex gap-2 mt-3">
          <textarea className="sp-input resize-none" rows={2} placeholder="Ask the assistant…" value={message} onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <button onClick={send} disabled={busy || !message.trim()} className="sp-btn sp-btn-accent">Send</button>
        </div>
      </Card>
    </AppShell>
  );
}
