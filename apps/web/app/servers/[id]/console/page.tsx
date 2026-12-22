'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { io, Socket } from 'socket.io-client';

export default function ConsolePage() {
  const params = useParams();
  const id = params?.id as string;
  const { token } = useAuth();
  const [lines, setLines] = useState<string[]>([]);
  const [cmd, setCmd] = useState('');
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!token || !id) return;
    const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1').replace(/\/api\/v1\/?$/, '');
    const socket = io(`${apiBase}/console`, { auth: { token }, transports: ['websocket'] });
    socketRef.current = socket;
    socket.on('ready', () => { socket.emit('join', { serverId: id }); });
    socket.on('console', (d: any) => { setLines((l) => [...l, d.line]); });
    socket.on('state', (d: any) => { setLines((l) => [...l, `[state] ${d.state}`]); });
    return () => { socket.disconnect(); };
  }, [token, id]);

  const send = () => {
    if (!cmd.trim()) return;
    socketRef.current?.emit('command', { serverId: id, command: cmd });
    setCmd('');
  };

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-4">Console</h1>
        <div className="bg-black text-green-300 font-mono text-sm p-4 rounded-xl h-96 overflow-auto">
          {lines.map((l, i) => <div key={i}>{l}</div>)}
        </div>
        <div className="mt-4 flex gap-2">
          <input className="flex-1 p-2 rounded bg-surface" value={cmd} onChange={(e) => setCmd(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
          <button className="px-4 py-2 bg-accent rounded" onClick={send}>Send</button>
        </div>
      </main>
    </div>
  );
}