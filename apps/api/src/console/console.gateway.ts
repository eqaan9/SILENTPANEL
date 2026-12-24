import { WebSocketGateway, WebSocketServer, SubscribeMessage, MessageBody, ConnectedSocket, OnGatewayConnection, OnGatewayDisconnect } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { prisma } from '../prisma';
import { AgentClientService } from '../agent/agent-client.service';

@WebSocketGateway({
  namespace: '/console',
  cors: {
    origin: (origin: string, cb: (err: Error | null, ok?: boolean) => void) => {
      const allowed = [process.env.WEB_ORIGIN, 'http://localhost:3000', 'http://localhost:3001', 'http://127.0.0.1:5173', 'http://localhost:5173'].filter(Boolean) as string[];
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
  private lastState = new Map<string, string>();

  constructor(private readonly jwt: JwtService, private readonly agent: AgentClientService) {}

  async handleConnection(client: Socket) {
    try {
      const token = (client.handshake.auth?.token as string) || (client.handshake.query?.token as string);
      if (!token) throw new Error('no token');
      const payload = this.jwt.verify(token);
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

  private isAdmin(role?: string) {
    return role === 'owner' || role === 'administrator';
  }

  private async canAccess(serverId: string, user: any, write = false): Promise<boolean> {
    const server = await prisma.server.findUnique({ where: { id: serverId } });
    if (!server) return false;
    if (this.isAdmin(user?.role) || server.ownerId === user?.sub) return true;
    const sub = await prisma.serverSubuser.findUnique({ where: { serverId_userId: { serverId, userId: user?.sub } } });
    if (!sub || sub.permissions.length === 0) return false;
    return !write || sub.permissions.includes('control') || sub.permissions.includes('*');
  }

  @SubscribeMessage('join')
  async handleJoin(@MessageBody() data: { serverId: string }, @ConnectedSocket() client: Socket) {
    const user = (client as any).user;
    if (!user || !data?.serverId || !(await this.canAccess(data.serverId, user))) {
      client.emit('error', { message: 'not allowed' });
      return { ok: false };
    }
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
    const user = (client as any).user;
    if (!user || !data?.serverId || !(await this.canAccess(data.serverId, user, true))) {
      client.emit('error', { message: 'not allowed' });
      return { ok: false };
    }
    const command = String(data.command ?? '').trim();
    if (!command || command.length > 1000) return { ok: false };
    const room = `server:${data.serverId}`;
    this.server.to(room).emit('console', { line: `> ${command}`, ts: Date.now() });
    try {
      const server = await prisma.server.findUnique({ where: { id: data.serverId } });
      if (!server?.containerId) throw new Error('Server container is not created yet');
      const out = await this.agent.commandServer(server.nodeId, data.serverId, command);
      if (out?.output) this.server.to(room).emit('console', { line: String(out.output), ts: Date.now() });
      return { ok: true, output: out?.output ?? '' };
    } catch (e: any) {
      this.server.to(room).emit('console', { line: `error: ${e?.message ?? e}`, ts: Date.now() });
      return { ok: false, error: String(e?.message ?? e) };
    }
  }

  private startStream(serverId: string) {
    if (this.pollers.has(serverId)) return;
    const poll = async () => {
      try {
        const server = await prisma.server.findUnique({ where: { id: serverId } });
        if (!server?.containerId) return;
        const room = `server:${serverId}`;
        const text = await this.agent.logsServer(server.nodeId, serverId);
        const prev = this.lastLogs.get(serverId) || '';
        if (text && text !== prev) {
          if (prev && text.startsWith(prev)) {
            const delta = text.slice(prev.length);
            if (delta.trim()) this.server.to(room).emit('console', { line: delta, ts: Date.now() });
          } else {
            this.server.to(room).emit('console', { line: text, ts: Date.now() });
          }
          this.lastLogs.set(serverId, text);
        }
        const st = await this.agent.stateServer(server.nodeId, serverId).catch(() => null);
        if (st?.state && st.state !== this.lastState.get(serverId)) {
          this.lastState.set(serverId, st.state);
          this.server.to(room).emit('state', { state: st.state, ts: Date.now() });
          const mapped = st.state === 'running' ? 'running' : st.state === 'crashed' ? 'crashed' : st.state === 'starting' ? 'starting' : 'offline';
          if (mapped !== server.state) {
            await prisma.server.update({ where: { id: serverId }, data: { state: mapped, lastStateChange: new Date() } }).catch(() => {});
          }
        }
      } catch {
        // The node may be offline; retry on next poll.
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
    this.lastState.delete(serverId);
  }

  emitConsole(serverId: string, line: string) {
    this.server.to(`server:${serverId}`).emit('console', { line, ts: Date.now() });
  }

  emitState(serverId: string, state: string) {
    this.server.to(`server:${serverId}`).emit('state', { state, ts: Date.now() });
  }
}
