'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import { useAuth } from '@/lib/auth';
import { apiBase } from '@/lib/api';
import { Notice } from '@/components/ui';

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
      setLines((l) => [...l.slice(-699), ...text.split('\n').filter(Boolean).map((t: string) => ({ text: t, ts: d.ts ?? Date.now() }))]);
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
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="sp-card overflow-hidden p-0">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border/60 bg-surface2/40">
          <div className="flex items-center gap-3">
            <div className="flex gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-danger/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-warning/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-success/80" />
            </div>
            <div>
              <div className="text-xs font-bold">Server Console</div>
              <div className="text-[10px] text-muted">Live output through the node agent</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {state && <span className="sp-badge">{state}</span>}
            <span className={`w-2 h-2 rounded-full ${connected ? 'bg-success shadow-[0_0_10px_var(--success)]' : 'bg-danger'}`} />
            <span className="text-[11px] text-muted hidden sm:inline">{connected ? 'Live stream connected' : 'Reconnecting…'}</span>
            <button onClick={() => setLines([])} className="sp-btn sp-btn-ghost text-xs px-2.5 py-1">Clear</button>
          </div>
        </div>
        <div className="sp-console h-[500px] overflow-y-auto p-4">
          {lines.length === 0 && (
            <div className="h-full grid place-items-center text-center">
              <div>
                <div className="text-2xl mb-2 text-muted/60">▸</div>
                <div className="text-xs text-muted">No console lines yet. Start the server to see its output.</div>
              </div>
            </div>
          )}
          {lines.map((l, i) => (
            <div key={i} className={`sp-pre ${/error|exception|failed/i.test(l.text) ? 'text-danger' : /warn/i.test(l.text) ? 'text-warning' : /Done \(|joined the game|Starting|Starting minecraft server/i.test(l.text) ? 'text-success' : 'text-foreground/85'}`}>{l.text}</div>
          ))}
          <div ref={bottomRef} />
        </div>
        <div className="p-3 border-t border-border/60 bg-surface2/35">
          <div className="flex items-center gap-2 rounded-xl border border-border/80 bg-background/60 px-3 py-1.5 focus-within:border-primary/70 focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_20%,transparent)]">
            <span className="text-primary font-mono text-sm font-bold">/</span>
            <input className="flex-1 bg-transparent border-0 outline-none text-sm font-mono py-1.5 placeholder:text-muted/70" placeholder="Type a command… (list, say hello, op Steve)" value={cmd} onChange={(e) => setCmd(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send(); }} />
            <button className="sp-btn sp-btn-primary text-xs px-3 py-1.5" onClick={send} disabled={!connected || !cmd.trim()}>Send ▸</button>
          </div>
          <p className="text-[10px] text-muted mt-2">Commands run through RCON inside the server container. Replies appear in this console.</p>
        </div>
      </div>
    </div>
  );
}
