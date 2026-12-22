import { WebSocketGateway, WebSocketServer, SubscribeMessage, MessageBody, ConnectedSocket, OnGatewayConnection, OnGatewayDisconnect } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { prisma } from '../prisma';
import { AgentClientService } from '../agent/agent-client.service';

@WebSocketGateway({
  namespace: '/console',
  cors: {
    origin: (origin: string, cb: (err: Error | null, ok?: boolean) => void) => {
      const allowed = [process.env.WEB_ORIGIN, 'http://localhost:3000', 'http://localhost:3001'].filter(Boolean) as string[];
      cb(null, !origin || allowed.includes(origin));
    },
  },
})
export class ConsoleGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private pollers = new Map<string, NodeJS.Timeout>();
  private lastLogs = new Map<string, string>();
  private roomClients = new Map<string, Set<string>>();

  constructor(private readonly jwt: JwtService, private readonly agent: AgentClientService) {}

  async handleConnection(client: Socket) {
    try {
      const token = (client.handshake.auth?.token as string) || (client.handshake.query?.token as string);
      if (!token) throw new Error('no token');
      const payload = this.jwt.verify(token, { secret: process.env.JWT_SECRET ?? 'dev-secret-change-me' });
      (client as any).user = payload;
      client.emit('ready', { userId: payload.sub });
    } catch {
      client.emit('error', { message: 'unauthorized' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    for (const [serverId, set] of this.roomClients.entries()) {
      if (set.delete(client.id) && set.size === 0) {
        this.stopStream(serverId);
      }
    }
  }

  @SubscribeMessage('join')
  handleJoin(@MessageBody() data: { serverId: string }, @ConnectedSocket() client: Socket) {
    const room = `server:${data.serverId}`;
    client.join(room);
    if (!this.roomClients.has(data.serverId)) this.roomClients.set(data.serverId, new Set());
    this.roomClients.get(data.serverId)!.add(client.id);
    this.startStream(data.serverId);
    client.emit('joined', { serverId: data.serverId });
    return { ok: true };
  }

  @SubscribeMessage('leave')
  handleLeave(@MessageBody() data: { serverId: string }, @ConnectedSocket() client: Socket) {
    const room = `server:${data.serverId}`;
    client.leave(room);
    const set = this.roomClients.get(data.serverId);
    if (set) {
      set.delete(client.id);
      if (set.size === 0) this.stopStream(data.serverId);
    }
    return { ok: true };
  }

  @SubscribeMessage('command')
  async handleCommand(@MessageBody() data: { serverId: string; command: string }, @ConnectedSocket() client: Socket) {
    const room = `server:${data.serverId}`;
    this.server.to(room).emit('console', { line: `> ${data.command}`, ts: Date.now() });
    try {
      const server = await prisma.server.findUnique({ where: { id: data.serverId } });
      if (server?.nodeId) {
        const cmd = data.command.trim().split(/\s+/);
        const out: any = await this.agent.execServer(server.nodeId, data.serverId, cmd.length ? cmd : ['/bin/sh', '-c', data.command]);
        const text = typeof out === 'string' ? out : (out?.output ?? JSON.stringify(out));
        if (text) this.server.to(room).emit('console', { line: String(text), ts: Date.now() });
      }
    } catch (e: any) {
      this.server.to(room).emit('console', { line: `error: ${e?.message ?? e}`, ts: Date.now() });
    }
    return { ok: true };
  }

  private startStream(serverId: string) {
    if (this.pollers.has(serverId)) return;
    const poll = async () => {
      try {
        const server = await prisma.server.findUnique({ where: { id: serverId } });
        if (!server?.nodeId) return;
        const text = await this.agent.logsServer(server.nodeId, serverId);
        const prev = this.lastLogs.get(serverId) || '';
        const room = `server:${serverId}`;
        if (text && text !== prev) {
          if (prev && text.startsWith(prev)) {
            const delta = text.slice(prev.length);
            if (delta.trim()) this.server.to(room).emit('console', { line: delta, ts: Date.now() });
          } else {
            this.server.to(room).emit('console', { line: text, ts: Date.now() });
          }
          this.lastLogs.set(serverId, text);
        }
      } catch {
        // ignore
      }
    };
    const interval = setInterval(poll, 2000);
    this.pollers.set(serverId, interval);
    poll();
  }

  private stopStream(serverId: string) {
    const t = this.pollers.get(serverId);
    if (t) clearInterval(t);
    this.pollers.delete(serverId);
    this.lastLogs.delete(serverId);
  }

  emitConsole(serverId: string, line: string) {
    this.server.to(`server:${serverId}`).emit('console', { line, ts: Date.now() });
  }

  emitState(serverId: string, state: string) {
    this.server.to(`server:${serverId}`).emit('state', { state, ts: Date.now() });
  }
}