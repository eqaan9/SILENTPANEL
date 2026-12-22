import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';

@Injectable()
export class AdminService {
  async overview() {
    const [users, nodes, servers, auditCount] = await Promise.all([
      prisma.user.count(),
      prisma.node.count(),
      prisma.server.count(),
      prisma.auditLog.count(),
    ]);
    const running = await prisma.server.count({ where: { state: 'running' } });
    const onlineNodes = await prisma.node.count({ where: { status: 'online' } });
    return { users, nodes, onlineNodes, servers, runningServers: running, auditCount };
  }

  listUsers() {
    return prisma.user.findMany({
      select: { id: true, email: true, username: true, suspended: true, roleId: true, createdAt: true, role: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getUser(id: string) {
    const u = await prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!u) throw new NotFoundException('User not found');
    return u;
  }

  async suspendUser(id: string) {
    await this.getUser(id);
    return prisma.user.update({ where: { id }, data: { suspended: true } });
  }

  async unsuspendUser(id: string) {
    await this.getUser(id);
    return prisma.user.update({ where: { id }, data: { suspended: false } });
  }

  async deleteUser(id: string) {
    await this.getUser(id);
    return prisma.user.delete({ where: { id } });
  }

  async resetPassword(id: string, password: string) {
    if (!password || password.length < 8) throw new BadRequestException('Password too short');
    await this.getUser(id);
    const bcrypt = await import('bcrypt');
    const hash = await bcrypt.hash(password, 12);
    return prisma.user.update({ where: { id }, data: { passwordHash: hash } });
  }

  async updateRole(id: string, roleId: string) {
    await this.getUser(id);
    return prisma.user.update({ where: { id }, data: { roleId } });
  }

  systemHealth() {
    return { status: 'ok', time: new Date().toISOString() };
  }

  async monitoring() {
    const nodes = await prisma.node.findMany({ include: { _count: { select: { servers: true } } } });
    const serversByState = await prisma.server.groupBy({ by: ['state'], _count: { _all: true } });
    return {
      nodes: nodes.map((n) => ({ id: n.id, name: n.name, status: n.status, servers: n._count.servers, lastHeartbeat: n.lastHeartbeat })),
      serversByState: serversByState.map((s) => ({ state: s.state, count: s._count._all })),
      time: new Date().toISOString(),
    };
  }
}
