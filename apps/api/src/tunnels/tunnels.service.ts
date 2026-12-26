import { Injectable, NotFoundException, ForbiddenException, BadRequestException, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { prisma } from '../prisma';
import {
  PlayitService,
  PLAYIT_EDITIONS,
  PLAYIT_SETUP_URL,
  PLAYIT_TUNNELS_URL,
  PlayitDiagnostic,
} from './playit.service';

@Injectable()
export class TunnelsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private syncing = false;

  constructor(private readonly playit: PlayitService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      this.syncAll().catch(() => {});
    }, 45000);
    if (this.timer.unref) this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async syncAll() {
    if (this.syncing) return;
    this.syncing = true;
    try {
      const tunnels = await prisma.tunnel.findMany({
        where: { status: { not: 'deleted' } },
        include: { server: { include: { node: true } } },
      });
      for (const t of tunnels) {
        await this.playit.verifyTunnel(t, t.server, t.server.node).catch(() => {});
      }
    } finally {
      this.syncing = false;
    }
  }

  private async loadServer(serverId: string, userId: string | undefined, isAdmin: boolean, write = false) {
    const server = await prisma.server.findUnique({
      where: { id: serverId },
      include: { node: true, allocations: true },
    });
    if (!server) throw new NotFoundException('Server not found');
    if (isAdmin || (userId && server.ownerId === userId)) return server;
    if (userId) {
      const sub = await prisma.serverSubuser.findUnique({
        where: { serverId_userId: { serverId, userId } },
      });
      if (sub) {
        const perms = sub.permissions ?? [];
        const allowed = perms.includes('*') || perms.includes('network') || (!write && (perms.includes('control') || perms.includes('console')));
        if (allowed) return server;
      }
    }
    throw new ForbiddenException('Not allowed');
  }

  private primaryAllocation(server: any) {
    return server.allocations?.find((a: any) => a.id === server.primaryAllocationId) ?? server.allocations?.[0] ?? null;
  }

  private serverSettings(server: any): any {
    return (server.settings && typeof server.settings === 'object') ? server.settings : {};
  }

  async list(serverId: string, userId: string | undefined, isAdmin: boolean) {
    const server = await this.loadServer(serverId, userId, isAdmin);
    const tunnels = await prisma.tunnel.findMany({
      where: { serverId, status: { not: 'deleted' } },
      orderBy: { createdAt: 'desc' },
    });
    const out: any[] = [];
    for (const t of tunnels) {
      const res = await this.playit.verifyTunnel(t, server, server.node).catch(() => null);
      const agent = res?.agent ?? await this.playit.refreshAgent(server.node).catch(() => null);
      out.push(this.playit.shapeTunnel(res?.tunnel ?? t, agent));
    }
    return out;
  }

  async network(serverId: string, userId: string | undefined, isAdmin: boolean) {
    const server = await this.loadServer(serverId, userId, isAdmin);
    const primary = this.primaryAllocation(server);
    const localPort = primary?.port ?? null;

    const rows = await prisma.tunnel.findMany({
      where: { serverId, status: { not: 'deleted' } },
      orderBy: [{ verified: 'desc' }, { createdAt: 'desc' }],
    });
    const tunnels: any[] = [];
    let agent: any = null;
    for (const row of rows) {
      const res = await this.playit.verifyTunnel(row, server, server.node).catch(() => null);
      if (res?.agent) agent = res.agent;
      tunnels.push(this.playit.shapeTunnel(res?.tunnel ?? row, res?.agent ?? agent));
    }
    if (!agent) agent = await this.playit.refreshAgent(server.node, localPort ?? undefined);

    const preferred = tunnels.find((t) => t.verified) ?? tunnels[0] ?? null;
    const settings = this.serverSettings(server);
    const connectionMethod = settings?.network?.connectionMethod === 'playit' ? 'playit' : 'direct';

    const publicAddress = preferred?.hostname && preferred?.port
      ? {
          address: `${preferred.hostname}:${preferred.port}`,
          hostname: preferred.hostname,
          port: preferred.port,
          verified: Boolean(preferred.verified),
          tunnelOnline: Boolean(preferred.tunnelOnline),
          serverReachable: Boolean(preferred.serverReachable),
          tunnelId: preferred.id,
          statusLabel: preferred.statusLabel,
          lastError: preferred.lastError,
        }
      : null;

    const pseudoTunnel = preferred ?? {
      edition: 'java',
      protocol: 'tcp',
      hostname: '',
      port: 0,
      localPort: localPort ?? 25565,
    };
    const diagnostics = this.playit.buildDiagnostics({
      node: server.node,
      nodeOnline: agent.nodeOnline,
      server,
      agent,
      tunnel: pseudoTunnel,
      live: null,
    });

    return {
      serverId: server.id,
      serverName: server.name,
      serverState: server.state,
      node: {
        id: server.node.id,
        name: server.node.name,
        location: server.node.location ?? null,
        status: agent.nodeStatus,
        publicAddress: server.node.publicAddress,
        privateAddress: server.node.privateAddress ?? null,
      },
      allocations: (server.allocations ?? []).map((a: any) => ({
        id: a.id,
        ip: a.ip,
        port: a.port,
        alias: a.alias ?? null,
        primary: a.primary || a.id === server.primaryAllocationId,
        assigned: a.assigned,
      })),
      primaryAllocationId: server.primaryAllocationId ?? primary?.id ?? null,
      localPort,
      localAddress: primary ? `${primary.ip}:${primary.port}` : null,
      hostLocalAddress: primary ? `127.0.0.1:${primary.port}` : null,
      connectionMethod,
      publicAddress,
      agent,
      tunnels,
      supportedEditions: PLAYIT_EDITIONS,
      serverEdition: 'java',
      setupUrl: PLAYIT_SETUP_URL,
      tunnelsUrl: PLAYIT_TUNNELS_URL,
      diagnostics,
    };
  }

  async updateConnectionMethod(serverId: string, userId: string | undefined, isAdmin: boolean, connectionMethod: string) {
    const server = await this.loadServer(serverId, userId, isAdmin, true);
    if (connectionMethod !== 'direct' && connectionMethod !== 'playit') {
      throw new BadRequestException('Connection method must be direct or playit.');
    }
    if (connectionMethod === 'playit') {
      const count = await prisma.tunnel.count({ where: { serverId, status: { not: 'deleted' } } });
      if (count === 0) throw new BadRequestException('Set up a Playit.gg tunnel before selecting Playit.gg as the connection method.');
    }
    const settings = this.serverSettings(server);
    const next = {
      ...settings,
      network: { ...(settings.network ?? {}), connectionMethod },
    };
    await prisma.server.update({ where: { id: serverId }, data: { settings: next } });
    return { ok: true, connectionMethod };
  }

  async check(serverId: string, userId: string | undefined, isAdmin: boolean, dto: any) {
    const server = await this.loadServer(serverId, userId, isAdmin);
    const primary = this.primaryAllocation(server);
    const localPort = Number(dto?.localPort ?? primary?.port ?? 0);
    if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) {
      throw new BadRequestException('Enter a valid local port between 1 and 65535.');
    }
    const edition = String(dto?.edition ?? 'java').toLowerCase();
    const protocol = String(dto?.protocol ?? (edition === 'java' ? 'tcp' : 'nethernet')).toLowerCase();
    if (edition === 'bedrock') {
      // Return an explicit unsupported result instead of throwing so the wizard can explain it.
      const agent = await this.playit.refreshAgent(server.node, localPort);
      const diagnostics: PlayitDiagnostic[] = [
        ...this.playit.buildDiagnostics({ node: server.node, nodeOnline: agent.nodeOnline, server, agent, live: null }),
        {
          code: 'UNSUPPORTED_PROTOCOL',
          severity: 'error',
          title: 'Unsupported protocol or platform',
          message: 'Playit Minecraft Bedrock uses the experimental NetherNet tunnel and needs WaterdogPE. This panel does not run or manage Bedrock servers, so a Java tunnel cannot be used for Bedrock clients.',
          action: 'Use a Minecraft Java server with the Minecraft Java (TCP) tunnel type.',
        },
      ];
      return {
        serverId: server.id,
        serverState: server.state,
        localPort,
        edition,
        protocol,
        supportedEditions: PLAYIT_EDITIONS,
        canInstallAgent: isAdmin,
        agent,
        live: null,
        diagnostics,
        setupUrl: PLAYIT_SETUP_URL,
        tunnelsUrl: PLAYIT_TUNNELS_URL,
      };
    }
    this.playit.assertSupportedEdition(edition, protocol, server);

    let hostname = '';
    let publicPort = 0;
    if (dto?.hostname) hostname = this.playit.normalizeHostname(dto.hostname);
    if (dto?.port !== undefined && dto?.port !== null) {
      publicPort = Number(dto.port);
      if (!Number.isInteger(publicPort) || publicPort < 1 || publicPort > 65535) {
        throw new BadRequestException('Enter a valid public port between 1 and 65535.');
      }
    }

    const res = await this.playit.checkLive(server.node, {
      localPort,
      protocol,
      publicHost: hostname || undefined,
      publicPort: publicPort || undefined,
    });
    const pseudoTunnel = {
      edition,
      protocol,
      hostname,
      port: publicPort,
      localPort,
    };
    const diagnostics = this.playit.buildDiagnostics({
      node: server.node,
      nodeOnline: res.nodeOnline,
      server,
      agent: res.agent,
      tunnel: hostname ? pseudoTunnel : null,
      live: res.live,
    });
    if (!hostname) {
      diagnostics.push({
        code: 'PUBLIC_ENDPOINT_PENDING',
        severity: 'warning',
        title: 'Public endpoint not assigned yet',
        message: 'No public hostname and port have been confirmed for this server yet.',
        action: `Create a tunnel in the Playit dashboard (${PLAYIT_TUNNELS_URL}) and enter its public address to test it.`,
      });
    }
    return {
      serverId: server.id,
      serverState: server.state,
      localPort,
      edition,
      protocol,
      supportedEditions: PLAYIT_EDITIONS,
      canInstallAgent: isAdmin,
      agent: res.agent,
      live: res.live,
      diagnostics,
      setupUrl: PLAYIT_SETUP_URL,
      tunnelsUrl: PLAYIT_TUNNELS_URL,
    };
  }

  async associate(serverId: string, userId: string | undefined, isAdmin: boolean, dto: any) {
    const server = await this.loadServer(serverId, userId, isAdmin, true);
    const primary = this.primaryAllocation(server);
    const localPort = Number(dto?.localPort ?? primary?.port ?? 0);
    if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) {
      throw new BadRequestException('Enter a valid local port between 1 and 65535.');
    }
    const allocationPorts = (server.allocations ?? []).map((a: any) => a.port);
    if (allocationPorts.length && !allocationPorts.includes(localPort)) {
      throw new BadRequestException(`Local port ${localPort} is not assigned to this server. Use one of: ${allocationPorts.join(', ')}.`);
    }
    const edition = String(dto?.edition ?? 'java').toLowerCase();
    const protocol = String(dto?.protocol ?? (edition === 'java' ? 'tcp' : 'nethernet')).toLowerCase();
    this.playit.assertSupportedEdition(edition, protocol, server);

    const hostname = this.playit.normalizeHostname(dto?.hostname);
    if (!hostname) throw new BadRequestException('Enter the public hostname from your Playit tunnel.');
    const port = Number(dto?.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new BadRequestException('Enter the public port from your Playit tunnel.');
    }
    if (!this.playit.isNodeOnline(server.node)) {
      throw new BadRequestException(`Node "${server.node.name}" is offline. Start the node agent and try again.`);
    }

    const res = await this.playit.checkLive(server.node, {
      localPort,
      protocol,
      publicHost: hostname,
      publicPort: port,
    });
    if (!['online', 'connecting'].includes(res.agent.status)) {
      throw new BadRequestException(
        res.agent.lastError ||
        `Playit agent on node "${server.node.name}" is ${res.agent.statusLabel}. An administrator must install or fix the agent in Admin → Infrastructure → Tunnels.`,
      );
    }

    const duplicate = await prisma.tunnel.findFirst({
      where: { hostname, port, status: { not: 'deleted' } },
    });
    if (duplicate && duplicate.serverId !== serverId) {
      throw new BadRequestException('This public address is already associated with another server.');
    }

    const rec = await prisma.playitAgent.findUnique({ where: { nodeId: server.nodeId } });
    const name = String(dto?.name ?? '').trim().slice(0, 80) || `${server.name} Java tunnel`;

    let tunnel = duplicate && duplicate.serverId === serverId
      ? await prisma.tunnel.update({
          where: { id: duplicate.id },
          data: { agentId: rec?.id ?? null, name, localPort, protocol, edition, lastError: null },
        })
      : await prisma.tunnel.create({
          data: {
            serverId,
            agentId: rec?.id ?? null,
            provider: 'playit',
            name,
            hostname,
            port,
            localPort,
            protocol,
            edition,
            status: 'pending',
          },
        });

    tunnel = await this.playit.applyVerification(tunnel, server.node, res.agent, res.live, res.nodeOnline);

    if (tunnel.verified) {
      const settings = this.serverSettings(server);
      await prisma.server.update({
        where: { id: serverId },
        data: { settings: { ...settings, network: { ...(settings.network ?? {}), connectionMethod: 'playit' } } },
      });
    }

    const diagnostics = this.playit.buildDiagnostics({
      node: server.node,
      nodeOnline: res.nodeOnline,
      server,
      agent: res.agent,
      tunnel,
      live: res.live,
    });

    return {
      tunnel: this.playit.shapeTunnel(tunnel, res.agent),
      agent: res.agent,
      live: res.live,
      diagnostics,
    };
  }

  async checkTunnelById(id: string, userId: string | undefined, isAdmin: boolean) {
    const t = await prisma.tunnel.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Tunnel not found');
    const server = await this.loadServer(t.serverId, userId, isAdmin);
    const res = await this.playit.verifyTunnel(t, server, server.node);
    return {
      tunnel: this.playit.shapeTunnel(res.tunnel, res.agent),
      agent: res.agent,
      live: res.live,
      diagnostics: res.diagnostics,
    };
  }

  async remove(id: string, userId: string | undefined, isAdmin: boolean, confirm = false) {
    const t = await prisma.tunnel.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Tunnel not found');
    const server = await this.loadServer(t.serverId, userId, isAdmin, true);
    if (!confirm) throw new BadRequestException('Confirmation is required to remove this tunnel association.');

    await prisma.tunnel.update({
      where: { id },
      data: {
        status: 'deleted',
        verified: false,
        tunnelOnline: false,
        serverReachable: false,
        lastError: null,
        lastCheckAt: new Date(),
      },
    });

    const remaining = await prisma.tunnel.count({ where: { serverId: t.serverId, status: { not: 'deleted' } } });
    const settings = this.serverSettings(server);
    if (remaining === 0 && settings?.network?.connectionMethod === 'playit') {
      await prisma.server.update({
        where: { id: t.serverId },
        data: { settings: { ...settings, network: { ...(settings.network ?? {}), connectionMethod: 'direct' } } },
      });
    }
    await prisma.auditLog.create({
      data: {
        userId: userId ?? null,
        action: 'playit.tunnel.remove',
        resource: 'tunnel',
        resourceId: t.id,
        metadata: { serverId: t.serverId, provider: 'playit' },
      },
    }).catch(() => {});

    return {
      ok: true,
      message: 'Association removed. The Playit agent and other servers on this node are not changed. Delete the tunnel in your Playit dashboard to stop forwarding.',
    };
  }

  // ---------- Admin ----------

  async adminOverview() {
    const nodes = await prisma.node.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { servers: true } } },
    });
    const agents: any[] = [];
    for (const node of nodes) {
      try {
        agents.push(await this.playit.refreshAgent(node));
      } catch (e: any) {
        const rec = await prisma.playitAgent.findUnique({ where: { nodeId: node.id } });
        agents.push(this.playit.publicAgent(node, rec, {
          status: 'offline',
          statusLabel: 'Offline',
          lastError: `Agent check failed: ${this.playit.sanitize(e?.message ?? e)}`,
          providerReachable: null,
          tunnelCount: rec?.tunnelCount ?? null,
          installed: Boolean(rec?.secretEncrypted),
          secretConfigured: Boolean(rec?.secretEncrypted),
        }));
      }
    }
    const agentMap = new Map(agents.map((a) => [a.nodeId, a]));

    const tunnels = await prisma.tunnel.findMany({
      where: { status: { not: 'deleted' } },
      orderBy: { createdAt: 'desc' },
      include: {
        server: {
          select: {
            id: true,
            name: true,
            state: true,
            nodeId: true,
            owner: { select: { username: true } },
            node: { select: { id: true, name: true, location: true } },
          },
        },
      },
    });

    const shaped = tunnels.map((t) => {
      const agent = agentMap.get(t.server.nodeId) ?? null;
      const shapedTunnel = this.playit.shapeTunnel(t, agent);
      const diagnostics = this.playit.buildDiagnostics({
        node: t.server.node,
        nodeOnline: Boolean(agent?.nodeOnline),
        server: { name: t.server.name, state: t.server.state },
        agent: agent ?? ({
          status: 'offline', statusLabel: 'Offline', lastError: 'No agent status', providerReachable: null,
        } as any),
        tunnel: t,
        live: null,
      });
      if (t.lastError) {
        diagnostics.unshift({
          code: t.status === 'error' ? 'TUNNEL_ERROR' : 'TUNNEL_PENDING',
          severity: t.status === 'error' ? 'error' : 'warning',
          title: t.status === 'error' ? 'Tunnel check failed' : 'Tunnel not verified',
          message: t.lastError,
        });
      }
      return {
        ...shapedTunnel,
        server: {
          id: t.server.id,
          name: t.server.name,
          state: t.server.state,
          owner: t.server.owner?.username ?? null,
        },
        node: {
          id: t.server.node.id,
          name: t.server.node.name,
          location: t.server.node.location ?? null,
        },
        agentStatusLabel: agent?.statusLabel ?? 'Unknown',
        diagnostics,
      };
    });

    const summary = {
      nodes: nodes.length,
      agentsOnline: agents.filter((a) => a.status === 'online').length,
      notConfigured: agents.filter((a) => a.status === 'not_configured' || a.status === 'claim_required').length,
      configurationErrors: agents.filter((a) => a.status === 'configuration_error').length,
      tunnels: shaped.length,
      verified: shaped.filter((t) => t.verified).length,
      errors: shaped.filter((t) => t.status === 'error' || t.lastError).length,
    };

    return {
      agents,
      tunnels: shaped,
      summary,
      setupUrl: PLAYIT_SETUP_URL,
      tunnelsUrl: PLAYIT_TUNNELS_URL,
    };
  }

  async adminCheckNode(nodeId: string) {
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node) throw new NotFoundException('Node not found');
    const agent = await this.playit.refreshAgent(node);
    return {
      agent,
      diagnostics: this.playit.buildDiagnostics({
        node,
        nodeOnline: agent.nodeOnline,
        agent,
        live: null,
      }),
    };
  }

  async installServerAgent(serverId: string, secretKey: string, userId: string | undefined, isAdmin: boolean) {
    const server = await this.loadServer(serverId, userId, isAdmin, true);
    if (!server.node) throw new NotFoundException('Server has no hosting node');
    const agent = await this.playit.installAgent(server.node.id, secretKey, userId);
    const diagnostics = this.playit.buildDiagnostics({ node: server.node, nodeOnline: agent.nodeOnline, agent, live: null });
    return { agent, diagnostics };
  }

  async adminInstallAgent(nodeId: string, secretKey: string, userId?: string) {
    const agent = await this.playit.installAgent(nodeId, secretKey, userId);
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    return {
      agent,
      diagnostics: this.playit.buildDiagnostics({ node, nodeOnline: agent.nodeOnline, agent, live: null }),
    };
  }

  async adminRemoveAgent(nodeId: string, confirm: boolean, userId?: string) {
    const agent = await this.playit.removeAgent(nodeId, confirm, userId);
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    return {
      agent,
      diagnostics: this.playit.buildDiagnostics({ node, nodeOnline: agent.nodeOnline, agent, live: null }),
    };
  }

  async adminDiagnoseTunnel(id: string) {
    const t = await prisma.tunnel.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Tunnel not found');
    if (t.status === 'deleted') throw new BadRequestException('This tunnel association is already removed.');
    const server = await prisma.server.findUnique({ where: { id: t.serverId }, include: { node: true, allocations: true } });
    if (!server) throw new NotFoundException('Server not found');
    const res = await this.playit.verifyTunnel(t, server, server.node);
    return {
      tunnel: this.playit.shapeTunnel(res.tunnel, res.agent),
      agent: res.agent,
      live: res.live,
      diagnostics: res.diagnostics,
    };
  }
}
