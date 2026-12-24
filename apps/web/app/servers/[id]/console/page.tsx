'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import { useAuth } from '@/lib/auth';
import { apiBase } from '@/lib/api';
import { Card, Notice } from '@/components/ui';

export default function ConsolePage() {
  const params = useParams();
  const id = params?.id as string;
  const { token } = useAuth();
  const [lines, setLines] = useState<{ text: string; ts: number }[]>([]);
  const [cmd, setCmd] = useState('');
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState('');
  const [error, setError] = useState('');
  const socketRef = useRef<Socket | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!token || !id) return;
    const base = apiBase().replace(/\/api\/v1\/?$/, '');
    const socket = io(`${base}/console`, { auth: { token }, transports: ['websocket'] });
    socketRef.current = socket;
    socket.on('connect', () => { setConnected(true); socket.emit('join', { serverId: id }); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('ready', () => { socket.emit('join', { serverId: id }); });
    socket.on('console', (d: any) => {
      const text = String(d.line ?? '');
      setLines((l) => [...l.slice(-499), ...text.split('\n').filter(Boolean).map((t: string) => ({ text: t, ts: d.ts ?? Date.now() }))]);
    });
    socket.on('state', (d: any) => setState(d.state));
    socket.on('error', (d: any) => setError(d.message ?? 'Connection error'));
    return () => { socket.disconnect(); };
  }, [token, id]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [lines]);

  const send = () => {
    const command = cmd.trim();
    if (!command || !socketRef.current) return;
    socketRef.current.emit('command', { serverId: id, command });
    setCmd('');
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${connected ? 'bg-success' : 'bg-danger'}`} />
          <span className="text-muted">{connected ? 'Live stream connected' : 'Reconnecting…'}</span>
          {state && <span className="sp-badge">{state}</span>}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setLines([])} className="sp-btn sp-btn-ghost text-xs px-2.5 py-1">Clear view</button>
        </div>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="sp-console rounded-xl h-[460px] overflow-y-auto p-4">
        {lines.length === 0 && <div className="text-xs text-muted">No log lines yet. Start the server to see its console output.</div>}
        {lines.map((l, i) => (
          <div key={i} className={`sp-pre ${/error|exception|failed/i.test(l.text) ? 'text-danger' : /warn/i.test(l.text) ? 'text-warning' : /Done \(|joined the game|Starting/i.test(l.text) ? 'text-success' : 'text-foreground/85'}`}>{l.text}</div>
        ))}
        <div ref={bottomRef} />
      </div>
      <Card>
        <div className="flex items-center gap-2">
          <span className="text-accent font-mono text-sm pl-1">/</span>
          <input className="sp-input font-mono" placeholder="Send a Minecraft command (e.g. list, say hello, op Steve)…" value={cmd} onChange={(e) => setCmd(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send(); }} />
          <button className="sp-btn sp-btn-accent" onClick={send} disabled={!connected}>Send</button>
        </div>
        <p className="text-[11px] text-muted mt-2">Commands run through RCON inside the server container and appear here with the server reply.</p>
      </Card>
    </div>
  );
}
