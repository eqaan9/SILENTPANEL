import { Injectable, NotFoundException, BadRequestException, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { prisma } from '../prisma';
import { AgentClientService } from '../agent/agent-client.service';
import { BackupsService } from '../backups/backups.service';

const ACTIONS = ['start', 'stop', 'restart', 'backup', 'command'];

function parseField(field: string, min: number, max: number): number[] | null {
  if (field === '*') return null;
  const out = new Set<number>();
  for (const part of field.split(',')) {
    const stepMatch = part.match(/^(\*|\d+-\d+|\d+)\/(\d+)$/);
    if (stepMatch) {
      const step = Number(stepMatch[2]);
      if (!step || step < 1) throw new BadRequestException('Invalid cron step');
      let start = min;
      let end = max;
      const range = stepMatch[1];
      if (range !== '*') {
        if (range.includes('-')) {
          const [a, b] = range.split('-').map(Number);
          start = a; end = b;
        } else {
          start = end = Number(range);
        }
      }
      if (start < min || end > max || start > end) throw new BadRequestException('Cron value out of range');
      for (let v = start; v <= end; v += step) out.add(v);
      continue;
    }
    if (part.includes('-')) {
      const [a, b] = part.split('-').map(Number);
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < min || b > max || a > b) throw new BadRequestException('Cron range out of range');
      for (let v = a; v <= b; v++) out.add(v);
    } else {
      const n = Number(part);
      if (!Number.isInteger(n) || n < min || n > max) throw new BadRequestException('Cron value out of range');
      out.add(n);
    }
  }
  return [...out].sort((a, b) => a - b);
}

export function validateCron(cron: string) {
  const fields = (cron ?? '').trim().split(/\s+/);
  if (fields.length !== 5) throw new BadRequestException('Cron must have 5 fields: minute hour day month weekday');
  parseField(fields[0], 0, 59);
  parseField(fields[1], 0, 23);
  parseField(fields[2], 1, 31);
  parseField(fields[3], 1, 12);
  parseField(fields[4], 0, 6);
  return fields;
}

export function nextRun(cron: string, from = new Date()): Date {
  const fields = validateCron(cron);
  const sets = [parseField(fields[0], 0, 59), parseField(fields[1], 0, 23), parseField(fields[2], 1, 31), parseField(fields[3], 1, 12), parseField(fields[4], 0, 6)];
  const match = (d: Date, i: number) => sets[i] === null || sets[i]!.includes(i === 0 ? d.getMinutes() : i === 1 ? d.getHours() : i === 2 ? d.getDate() : i === 3 ? d.getMonth() + 1 : d.getDay());
  const d = new Date(from.getTime());
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  for (let i = 0; i < 366 * 24 * 60; i++) {
    if (match(d, 0) && match(d, 1) && match(d, 2) && match(d, 3) && match(d, 4)) return new Date(d.getTime());
    d.setMinutes(d.getMinutes() + 1);
  }
  throw new BadRequestException('Cron expression has no upcoming run time');
}

@Injectable()
export class SchedulesService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(private readonly agent: AgentClientService, private readonly backups: BackupsService) {}

  onModuleInit() {
    this.timer = setInterval(() => this.runDue().catch(() => {}), 60000);
    if (this.timer.unref) this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async server(serverId: string, user: any) {
    const s = await prisma.server.findUnique({ where: { id: serverId } });
    if (!s) throw new NotFoundException('Server not found');
    const admin = user.role === 'owner' || user.role === 'administrator';
    if (!admin && s.ownerId !== user.sub) throw new NotFoundException('Server not found');
    return s;
  }

  async list(serverId: string, user: any) {
    await this.server(serverId, user);
    return prisma.schedule.findMany({
      where: { serverId },
      orderBy: { createdAt: 'desc' },
      include: { executions: { orderBy: { startedAt: 'desc' }, take: 5 } },
    });
  }

  async create(serverId: string, user: any, body: { name: string; cron: string; action: string; payload?: any; enabled?: boolean; timezone?: string }) {
    await this.server(serverId, user);
    if (!ACTIONS.includes(body.action)) throw new BadRequestException('Unsupported schedule action');
    if (body.action === 'command' && !String(body.payload?.command ?? '').trim()) throw new BadRequestException('Command payload is required');
    const cron = String(body.cron ?? '').trim();
    const run = nextRun(cron);
    return prisma.schedule.create({
      data: {
        serverId,
        name: String(body.name ?? 'Schedule').slice(0, 80),
        cron,
        timezone: body.timezone || 'UTC',
        action: body.action as any,
        payload: body.payload ?? undefined,
        enabled: body.enabled !== false,
        nextRun: run,
      },
    });
  }

  async update(id: string, user: any, body: any) {
    const sched = await prisma.schedule.findUnique({ where: { id } });
    if (!sched) throw new NotFoundException('Schedule not found');
    await this.server(sched.serverId, user);
    const data: any = {};
    if (body.name !== undefined) data.name = String(body.name).slice(0, 80);
    if (body.enabled !== undefined) data.enabled = Boolean(body.enabled);
    if (body.cron !== undefined) {
      const cron = String(body.cron).trim();
      data.cron = cron;
      data.nextRun = nextRun(cron);
    }
    if (body.action !== undefined) {
      if (!ACTIONS.includes(body.action)) throw new BadRequestException('Unsupported schedule action');
      data.action = body.action;
    }
    if (body.payload !== undefined) data.payload = body.payload;
    return prisma.schedule.update({ where: { id }, data });
  }

  async remove(id: string, user: any) {
    const sched = await prisma.schedule.findUnique({ where: { id } });
    if (!sched) throw new NotFoundException('Schedule not found');
    await this.server(sched.serverId, user);
    await prisma.schedule.delete({ where: { id } });
    return { ok: true };
  }

  async runNow(id: string, user: any) {
    const sched = await prisma.schedule.findUnique({ where: { id } });
    if (!sched) throw new NotFoundException('Schedule not found');
    await this.server(sched.serverId, user);
    return this.execute(sched);
  }

  async runDue() {
    const due = await prisma.schedule.findMany({ where: { enabled: true, nextRun: { lte: new Date() } }, take: 20 });
    for (const s of due) {
      const next = nextRun(s.cron);
      await prisma.schedule.update({ where: { id: s.id }, data: { lastRun: new Date(), nextRun: next } }).catch(() => {});
      await this.execute(s).catch(() => {});
    }
    // Bound execution history.
    const old = await prisma.scheduleExecution.findMany({ orderBy: { startedAt: 'asc' }, take: 5000, select: { id: true } });
    if (old.length === 5000) await prisma.scheduleExecution.deleteMany({ where: { id: { in: old.map((o) => o.id) } } }).catch(() => {});
  }

  async execute(sched: any) {
    const exec = await prisma.scheduleExecution.create({ data: { scheduleId: sched.id, status: 'running' } });
    try {
      const server = await prisma.server.findUnique({ where: { id: sched.serverId } });
      if (!server) throw new Error('Server not found');
      let output = '';
      if (sched.action === 'backup') {
        const b = await this.backups.create(server.id, server.ownerId, true, `scheduled-${Date.now()}`);
        output = `Backup ${b.id} completed`;
      } else if (sched.action === 'command') {
        if (!server.containerId) throw new Error('Server container is not created yet');
        const res = await this.agent.commandServer(server.nodeId, server.id, String(sched.payload?.command ?? ''));
        output = res?.output ?? '';
      } else if (sched.action === 'start' || sched.action === 'stop' || sched.action === 'restart') {
        // Lifecycle calls are done through the agent directly so schedules do not depend on request context.
        if (!server.containerId) {
          if (sched.action === 'stop') { output = 'Server already offline'; }
          else throw new Error('Server container is not created yet');
        } else if (sched.action === 'stop') {
          await this.agent.stopServer(server.nodeId, server.id);
          await prisma.server.update({ where: { id: server.id }, data: { state: 'offline', lastStateChange: new Date() } });
          output = 'Server stopped';
        } else if (sched.action === 'start') {
          await this.agent.startServer(server.nodeId, server.id);
          await prisma.server.update({ where: { id: server.id }, data: { state: 'running', lastStateChange: new Date() } });
          output = 'Server started';
        } else {
          await this.agent.restartServer(server.nodeId, server.id);
          await prisma.server.update({ where: { id: server.id }, data: { state: 'running', lastStateChange: new Date() } });
          output = 'Server restarted';
        }
      } else {
        throw new Error('Unsupported action');
      }
      return prisma.scheduleExecution.update({ where: { id: exec.id }, data: { status: 'completed', output: output.slice(0, 2000), finishedAt: new Date() } });
    } catch (e: any) {
      return prisma.scheduleExecution.update({ where: { id: exec.id }, data: { status: 'failed', output: String(e?.message ?? e).slice(0, 2000), finishedAt: new Date() } });
    }
  }
}
