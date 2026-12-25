import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import * as crypto from 'crypto';

const HEARTBEAT_TIMEOUT_MS = 120000;

function effectiveNodeStatus(n: any) {
  if (n.maintenance) return 'maintenance';
  if (n.lastHeartbeat && Date.now() - new Date(n.lastHeartbeat).getTime() <= HEARTBEAT_TIMEOUT_MS) return 'online';
  return n.status === 'error' ? 'error' : 'offline';
}

@Injectable()
export class AdminService {
  async overview() {
    const [users, nodes, servers, running, allocations, backups, auditCount, tickets] = await Promise.all([
      prisma.user.count(),
      prisma.node.findMany(),
      prisma.server.count(),
      prisma.server.count({ where: { state: 'running' } }),
      prisma.allocation.count(),
      prisma.backup.count(),
      prisma.auditLog.count(),
      prisma.invitation.count({ where: { acceptedAt: null } }),
    ]);
    const onlineNodes = nodes.filter((n) => effectiveNodeStatus(n) === 'online').length;
    const serversByState = await prisma.server.groupBy({ by: ['state'], _count: { _all: true } });
    const recentActivity = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { user: { select: { username: true } } },
    });
    const recentServers = await prisma.server.findMany({
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: { owner: { select: { username: true } }, node: { select: { name: true } } },
    });

    // Real resource usage and traffic from the latest node metrics.
    const recentMetrics = await prisma.nodeMetric.findMany({
      orderBy: { recordedAt: 'desc' },
      take: 120,
    });
    const latestByNode = new Map<string, typeof recentMetrics[number]>();
    for (const m of recentMetrics) {
      if (!latestByNode.has(m.nodeId)) latestByNode.set(m.nodeId, m);
    }
    const latest = [...latestByNode.values()];
    const sum = (fn: (m: typeof latest[number]) => number) => latest.reduce((acc, m) => acc + fn(m), 0);
    const memoryUsedMb = Math.round(sum((m) => m.ramUsedMb));
    const memoryTotalMb = Math.round(sum((m) => m.ramTotalMb));
    const diskUsedGb = Number(sum((m) => m.diskUsedGb).toFixed(1));
    const diskTotalGb = Number(sum((m) => m.diskTotalGb).toFixed(1));
    const cpuPercent = latest.length
      ? Number((sum((m) => m.cpuPercent) / latest.length).toFixed(1))
      : 0;
    const trafficSeries = recentMetrics
      .slice()
      .reverse()
      .slice(-24)
      .map((m) => ({
        t: m.recordedAt,
        rx: Number(m.networkRx),
        tx: Number(m.networkTx),
        cpu: Number(m.cpuPercent),
      }));

    return {
      users, nodes: nodes.length, onlineNodes, offlineNodes: nodes.length - onlineNodes,
      servers, runningServers: running, allocations, backups, auditCount, pendingInvitations: tickets,
      serversByState: serversByState.map((s) => ({ state: s.state, count: s._count._all })),
      recentActivity, recentServers,
      resourceUsage: {
        cpuPercent,
        memoryUsedMb,
        memoryTotalMb,
        diskUsedGb,
        diskTotalGb,
        nodesWithMetrics: latest.length,
        memoryPercent: memoryTotalMb > 0 ? Number(((memoryUsedMb / memoryTotalMb) * 100).toFixed(1)) : 0,
        diskPercent: diskTotalGb > 0 ? Number(((diskUsedGb / diskTotalGb) * 100).toFixed(1)) : 0,
      },
      networkTraffic: {
        rxBytes: sum((m) => Number(m.networkRx)),
        txBytes: sum((m) => Number(m.networkTx)),
        series: trafficSeries,
      },
      systemStatus: {
        database: 'ok',
        nodesOnline: onlineNodes,
        nodesTotal: nodes.length,
        maintenance: nodes.filter((n) => n.maintenance).length,
        time: new Date().toISOString(),
      },
    };
  }

  listUsers() {
    return prisma.user.findMany({
      select: {
        id: true, email: true, username: true, suspended: true, roleId: true, createdAt: true, twoFactorEnabled: true,
        role: { select: { name: true } },
        _count: { select: { servers: true, sessions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getUser(id: string) {
    const u = await prisma.user.findUnique({
      where: { id },
      include: { role: true, servers: { select: { id: true, name: true, state: true } }, sessions: { select: { id: true, createdAt: true, lastActivity: true, ipAddress: true } } },
    });
    if (!u) throw new NotFoundException('User not found');
    const { passwordHash, twoFactorSecret, backupCodes, ...safe } = u;
    return safe;
  }

  async createUser(data: { email: string; username: string; password: string; roleId?: string; role?: string }) {
    if (!data.email || !data.username || !data.password || data.password.length < 8) throw new BadRequestException('Email, username and an 8+ character password are required');
    const existing = await prisma.user.findFirst({ where: { OR: [{ email: data.email }, { username: data.username }] } });
    if (existing) throw new BadRequestException('Email or username already exists');
    const roleName = data.role === 'admin' ? 'administrator' : data.role || 'customer';
    const role = data.roleId
      ? await prisma.role.findUnique({ where: { id: data.roleId } })
      : await prisma.role.findUnique({ where: { name: roleName } });
    if (!role) throw new BadRequestException('Role not found');
    const bcrypt = await import('bcrypt');
    const passwordHash = await bcrypt.hash(data.password, 12);
    return prisma.user.create({
      data: { email: data.email, username: data.username, passwordHash, roleId: role.id },
      select: { id: true, email: true, username: true, role: { select: { name: true } } },
    });
  }

  async updateUser(id: string, patch: { username?: string; email?: string; role?: string; roleId?: string; suspended?: boolean }) {
    const user = await this.getUser(id);
    const data: any = {};
    if (patch.username !== undefined) {
      const username = String(patch.username).trim();
      if (username.length < 3 || username.length > 20) throw new BadRequestException('Username must be 3-20 characters');
      const taken = await prisma.user.findFirst({ where: { username, NOT: { id } } });
      if (taken) throw new BadRequestException('Username already exists');
      data.username = username;
    }
    if (patch.email !== undefined) {
      const email = String(patch.email).trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BadRequestException('Invalid email');
      const taken = await prisma.user.findFirst({ where: { email, NOT: { id } } });
      if (taken) throw new BadRequestException('Email already exists');
      data.email = email;
    }
    if (patch.suspended !== undefined) data.suspended = Boolean(patch.suspended);
    let roleId = patch.roleId;
    if (!roleId && patch.role) {
      const roleName = patch.role === 'admin' ? 'administrator' : patch.role;
      const role = await prisma.role.findUnique({ where: { name: roleName } });
      if (!role) throw new BadRequestException('Role not found');
      roleId = role.id;
    }
    if (roleId) {
      if (user.role.name === 'owner' && roleId !== user.roleId) {
        const owners = await prisma.user.count({ where: { role: { name: 'owner' } } });
        if (owners <= 1) throw new BadRequestException('Cannot demote the last owner');
      }
      data.roleId = roleId;
    }
    return prisma.user.update({
      where: { id },
      data,
      select: { id: true, email: true, username: true, suspended: true, role: { select: { name: true } } },
    });
  }

  async suspendUser(id: string) {
    await this.getUser(id);
    return prisma.user.update({ where: { id }, data: { suspended: true } });
  }

  async unsuspendUser(id: string) {
    await this.getUser(id);
    return prisma.user.update({ where: { id }, data: { suspended: false } });
  }

  async deleteUser(id: string, reassignToId?: string) {
    const user = await this.getUser(id);
    if (user.role.name === 'owner') {
      const owners = await prisma.user.count({ where: { role: { name: 'owner' } } });
      if (owners <= 1) throw new BadRequestException('Cannot delete the last owner account');
    }
    const owned = await prisma.server.count({ where: { ownerId: id } });
    if (owned > 0) {
      if (!reassignToId || reassignToId === id) throw new BadRequestException('Reassign this user\'s servers before deleting the account');
      const target = await prisma.user.findUnique({ where: { id: reassignToId } });
      if (!target) throw new BadRequestException('Reassignment target not found');
      await prisma.server.updateMany({ where: { ownerId: id }, data: { ownerId: reassignToId } });
    }
    await prisma.serverSubuser.deleteMany({ where: { userId: id } });
    return prisma.user.delete({ where: { id } });
  }

  async resetPassword(id: string, password: string) {
    if (!password || password.length < 8) throw new BadRequestException('Password too short');
    await this.getUser(id);
    const bcrypt = await import('bcrypt');
    const hash = await bcrypt.hash(password, 12);
    await prisma.session.deleteMany({ where: { userId: id } });
    return prisma.user.update({ where: { id }, data: { passwordHash: hash }, select: { id: true, email: true } });
  }

  async updateRole(id: string, roleId: string) {
    await this.getUser(id);
    const role = await prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new BadRequestException('Role not found');
    return prisma.user.update({ where: { id }, data: { roleId }, select: { id: true, roleId: true } });
  }

  async roles() {
    const roles = await prisma.role.findMany({ include: { permissions: true, _count: { select: { users: true } } }, orderBy: { createdAt: 'asc' } });
    return roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      users: r._count.users,
      isSystem: ['owner', 'administrator', 'moderator', 'support', 'customer'].includes(r.name),
      permissions: r.permissions.map((p) => (p.action === '*' ? '*' : `${p.action}.${p.resource}`)),
    }));
  }

  async createRole(data: { name: string; description?: string; permissions?: string[] }) {
    const name = (data.name ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (name.length < 2) throw new BadRequestException('Invalid role name');
    const exists = await prisma.role.findUnique({ where: { name } });
    if (exists) throw new BadRequestException('Role already exists');
    const role = await prisma.role.create({ data: { name, description: data.description } });
    await this.setRolePermissions(role.id, data.permissions ?? []);
    return this.roles();
  }

  async updateRoleMeta(id: string, data: { name?: string; description?: string }) {
    const role = await prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    return prisma.role.update({ where: { id }, data: { description: data.description } });
  }

  async deleteRole(id: string) {
    const role = await prisma.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
    if (!role) throw new NotFoundException('Role not found');
    if (['owner', 'administrator', 'moderator', 'support', 'customer'].includes(role.name)) throw new BadRequestException('System roles cannot be deleted');
    if (role._count.users > 0) throw new BadRequestException('Move users to another role first');
    await prisma.role.delete({ where: { id } });
    return { ok: true };
  }

  async setRolePermissions(id: string, permissions: string[]) {
    const role = await prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.name === 'owner') return { ok: true };
    const clean = [...new Set((permissions ?? []).map((p) => String(p).trim()).filter((p) => p === '*' || /^[a-z]+\.[a-z]+$/.test(p)))];
    await prisma.permission.deleteMany({ where: { roleId: id } });
    if (clean.length) {
      await prisma.permission.createMany({
        data: clean.map((p) => ({ roleId: id, action: p === '*' ? '*' : p.split('.')[0], resource: p === '*' ? '*' : p.split('.')[1] })),
        skipDuplicates: true,
      });
    }
    return { ok: true, permissions: clean };
  }

  async invitations() {
    const inv = await prisma.invitation.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
    return inv.map((i) => ({ id: i.id, email: i.email, roleId: i.roleId, invitedBy: i.invitedBy, expiresAt: i.expiresAt, acceptedAt: i.acceptedAt, createdAt: i.createdAt }));
  }

  async createInvitation(invitedBy: string, email: string, roleId: string, expiresInHours = 72) {
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BadRequestException('Valid email required');
    const role = await prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new BadRequestException('Role not found');
    const raw = crypto.randomBytes(24).toString('hex');
    const rec = await prisma.invitation.create({
      data: {
        email: email.toLowerCase(),
        roleId,
        invitedBy,
        tokenHash: crypto.createHash('sha256').update(raw).digest('hex'),
        expiresAt: new Date(Date.now() + Math.min(Math.max(expiresInHours, 1), 720) * 60 * 60 * 1000),
      },
    });
    return { id: rec.id, email: rec.email, token: raw, expiresAt: rec.expiresAt, role: role.name };
  }

  async revokeInvitation(id: string) {
    await prisma.invitation.delete({ where: { id } });
    return { ok: true };
  }

  async listBackups() {
    const rows = await prisma.backup.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { server: { select: { id: true, name: true, owner: { select: { username: true } } } } },
    });
    return rows.map((b) => ({ ...b, size: Number(b.size) }));
  }

  async listSchedules() {
    return prisma.schedule.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { server: { select: { id: true, name: true } }, executions: { orderBy: { startedAt: 'desc' }, take: 3 } },
    });
  }

  async listAllTunnels() {
    const tunnels = await prisma.tunnel.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
    const serverIds = [...new Set(tunnels.map((t) => t.serverId))];
    const servers = await prisma.server.findMany({ where: { id: { in: serverIds } }, select: { id: true, name: true, owner: { select: { username: true } } } });
    return tunnels.map((t) => ({ ...t, server: servers.find((s) => s.id === t.serverId) ?? null }));
  }

  async systemHealth() {
    const dbOk = await prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
    const nodes = await prisma.node.findMany();
    const mem = process.memoryUsage();
    return {
      status: dbOk ? 'ok' : 'degraded',
      time: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memoryMb: Math.round(mem.rss / (1024 * 1024)),
      database: { ok: dbOk },
      nodes: { total: nodes.length, online: nodes.filter((n) => effectiveNodeStatus(n) === 'online').length },
    };
  }

  async monitoring() {
    const nodes = await prisma.node.findMany({
      include: { _count: { select: { servers: true } }, nodeMetrics: { orderBy: { recordedAt: 'desc' }, take: 30 } },
    });
    const serversByState = await prisma.server.groupBy({ by: ['state'], _count: { _all: true } });
    return {
      nodes: nodes.map((n) => ({
        id: n.id, name: n.name, status: effectiveNodeStatus(n), maintenance: n.maintenance,
        servers: n._count.servers, lastHeartbeat: n.lastHeartbeat,
        latestMetric: n.nodeMetrics[0] ?? null,
        metrics: n.nodeMetrics.slice().reverse().map((m) => ({ ...m, networkRx: Number(m.networkRx), networkTx: Number(m.networkTx) })),
      })),
      serversByState: serversByState.map((s) => ({ state: s.state, count: s._count._all })),
      time: new Date().toISOString(),
    };
  }
}
