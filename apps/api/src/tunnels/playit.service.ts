import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { prisma } from '../prisma';
import { AgentClientService } from '../agent/agent-client.service';
import { encryptSecret } from '../integrations/integrations.service';
import { NODE_HEARTBEAT_TIMEOUT_MS } from '../nodes/node-status';

/**
 * Playit.gg integration.
 *
 * Official provider facts (checked December 2026):
 * - The official agent runs on the game host (Docker image
 *   ghcr.io/playit-cloud/playit-agent, host networking on Linux).
 * - The Docker agent needs a secret key generated in the Playit account
 *   wizard. The agent is claimed by that key.
 * - Tunnels are created in the Playit dashboard (Tunnels page), not through
 *   a public provisioning API. The documented public API only exposes
 *   firewall endpoints, so this panel never invents tunnel API calls.
 * - Successful agent logs contain: "playit connected; tunnels loaded".
 */


export const PLAYIT_SETUP_URL = 'https://playit.gg/account/setup/wizard/new-account/docker/docker-name';
export const PLAYIT_TUNNELS_URL = 'https://playit.gg/account/tunnels';

export type PlayitAgentStatus =
  | 'not_configured'
  | 'claim_required'
  | 'connecting'
  | 'online'
  | 'offline'
  | 'configuration_error';

export const AGENT_STATUS_LABEL: Record<PlayitAgentStatus, string> = {
  not_configured: 'Not configured',
  claim_required: 'Claim required',
  connecting: 'Connecting',
  online: 'Online',
  offline: 'Offline',
  configuration_error: 'Configuration error',
};

export interface PlayitEdition {
  id: string;
  label: string;
  protocol: string;
  playitTunnelType: string;
  supported: boolean;
  note: string;
}

export const PLAYIT_EDITIONS: PlayitEdition[] = [
  {
    id: 'java',
    label: 'Minecraft Java',
    protocol: 'tcp',
    playitTunnelType: 'Minecraft Java',
    supported: true,
    note: 'Use the Minecraft Java tunnel type with origin 127.0.0.1 and this server port.',
  },
  {
    id: 'bedrock',
    label: 'Minecraft Bedrock (NetherNet)',
    protocol: 'nethernet',
    playitTunnelType: 'Minecraft Bedrock (NetherNet)',
    supported: false,
    note: 'Bedrock Dedicated Server is not managed by this panel, and Playit NetherNet needs WaterdogPE plus the experimental tunnel type. A Java tunnel does not support Bedrock.',
  },
];

export interface PlayitDiagnostic {
  code: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  message: string;
  action?: string;
}

export interface PlayitAgentView {
  nodeId: string;
  nodeName: string;
  nodeLocation: string | null;
  nodeStatus: string;
  status: PlayitAgentStatus;
  statusLabel: string;
  lastCheckAt: string | Date | null;
  lastError: string | null;
  tunnelCount: number | null;
  providerReachable: boolean | null;
  secretConfigured: boolean;
  installed: boolean;
  method: string;
  containerName: string;
  nodeOnline: boolean;
  localReachable: boolean | null;
  containerRunning: boolean;
  connected: boolean;
  setupUrl: string;
  tunnelsUrl: string;
}

interface DerivedAgent {
  status: PlayitAgentStatus;
  statusLabel: string;
  lastError: string | null;
  providerReachable: boolean | null;
  tunnelCount: number | null;
  installed: boolean;
  secretConfigured: boolean;
}

@Injectable()
export class PlayitService {
  constructor(private readonly agent: AgentClientService) {}

  isNodeOnline(node: any): boolean {
    if (!node || node.maintenance) return false;
    if (!node.agentSecret) return false;
    return Date.now() - new Date(node.lastHeartbeat ?? 0).getTime() <= NODE_HEARTBEAT_TIMEOUT_MS;
  }

  sanitize(value: any): string | null {
    if (value === undefined || value === null) return null;
    const text = String(value).replace(/[\r\n]+/g, ' ').trim();
    if (!text) return null;
    // Strip anything that looks like a key or token before showing or storing it.
    const cleaned = text.replace(/[A-Za-z0-9+/=_-]{32,}/g, '[redacted]');
    return cleaned.slice(0, 320);
  }

  assertSupportedEdition(editionInput: string | undefined, protocolInput: string | undefined, server?: any) {
    const edition = (editionInput ?? 'java').toLowerCase();
    const protocol = (protocolInput ?? 'tcp').toLowerCase();
    if (edition === 'bedrock') {
      throw new BadRequestException(
        'Minecraft Bedrock tunnels use Playit NetherNet (UDP) and need WaterdogPE. This panel only runs Java servers, so Bedrock tunnels are not supported here. A Java tunnel does not support Bedrock clients.',
      );
    }
    if (edition !== 'java') {
      throw new BadRequestException('Unsupported server edition. Use "java" for Minecraft Java.');
    }
    if (protocol !== 'tcp') {
      throw new BadRequestException(
        'Playit Minecraft Java tunnels use TCP only. UDP and TCP+UDP tunnels are for other services (for example Simple Voice Chat) and are not provisioned here.',
      );
    }
    const software = String(server?.software ?? '').toLowerCase();
    if (software.includes('bedrock')) {
      throw new BadRequestException('This server is a Bedrock server. Bedrock is not supported by the Java Playit tunnel flow.');
    }
    return { edition, protocol };
  }

  normalizeHostname(input?: string): string {
    let host = String(input ?? '').trim().toLowerCase();
    host = host.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    host = host.replace(/\.$/, '');
    if (!host) return '';
    if (host.length > 253 || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host) || host.includes('..')) {
      throw new BadRequestException('Enter only the public hostname from the Playit tunnel (for example survival.joinmc.link), without a protocol or path.');
    }
    return host;
  }

  private deriveAgent(rec: any, live: any): DerivedAgent {
    const storedSecret = Boolean(rec?.secretEncrypted);
    const secretConfigured = storedSecret || Boolean(live?.secretConfigured);
    const installed = Boolean(live?.installed ?? live?.containerExists);
    let status: PlayitAgentStatus;
    let lastError: string | null = null;

    if (!secretConfigured) {
      if (installed) {
        status = 'claim_required';
        lastError = 'Playit agent needs a secret key from your Playit account.';
      } else {
        status = 'not_configured';
      }
    } else if (live?.authError || live?.configurationError) {
      status = 'configuration_error';
      lastError = this.sanitize(live?.authError || live?.error) || 'Playit rejected the agent secret key.';
    } else if (!live?.containerRunning) {
      status = 'offline';
      lastError = this.sanitize(live?.error) || 'Playit agent container is not running on the node.';
    } else if (live?.connected) {
      status = 'online';
    } else {
      status = 'connecting';
    }

    return {
      status,
      statusLabel: AGENT_STATUS_LABEL[status],
      lastError,
      providerReachable: live?.providerReachable ?? null,
      tunnelCount: live?.tunnelCount ?? null,
      installed,
      secretConfigured,
    };
  }

  private async persistAgent(node: any, rec: any, derived: DerivedAgent) {
    const data = {
      status: derived.status,
      lastCheckAt: new Date(),
      lastError: derived.lastError,
      tunnelCount: derived.tunnelCount,
      providerReachable: derived.providerReachable,
    };
    if (rec) return prisma.playitAgent.update({ where: { id: rec.id }, data });
    return prisma.playitAgent.upsert({
      where: { nodeId: node.id },
      update: data,
      create: { nodeId: node.id, ...data },
    });
  }

  publicAgent(node: any, rec: any, derived: DerivedAgent, extra?: { nodeOnline?: boolean; live?: any }): PlayitAgentView {
    const nodeOnline = extra?.nodeOnline ?? this.isNodeOnline(node);
    return {
      nodeId: node.id,
      nodeName: node.name,
      nodeLocation: node.location ?? null,
      nodeStatus: nodeOnline ? 'online' : node.maintenance ? 'maintenance' : node.status ?? 'offline',
      status: derived.status,
      statusLabel: AGENT_STATUS_LABEL[derived.status],
      lastCheckAt: rec?.lastCheckAt ?? new Date(),
      lastError: derived.lastError,
      tunnelCount: derived.tunnelCount,
      providerReachable: derived.providerReachable,
      secretConfigured: derived.secretConfigured,
      installed: derived.installed,
      method: rec?.method ?? 'docker',
      containerName: rec?.containerName ?? 'silentpanel-playit',
      nodeOnline,
      localReachable: extra?.live?.localReachable ?? null,
      containerRunning: Boolean(extra?.live?.containerRunning),
      connected: Boolean(extra?.live?.connected),
      setupUrl: PLAYIT_SETUP_URL,
      tunnelsUrl: PLAYIT_TUNNELS_URL,
    };
  }

  private offlineView(node: any, rec: any, message: string): PlayitAgentView {
    const derived: DerivedAgent = {
      status: 'offline',
      statusLabel: AGENT_STATUS_LABEL.offline,
      lastError: message,
      providerReachable: null,
      tunnelCount: rec?.tunnelCount ?? null,
      installed: Boolean(rec?.secretEncrypted),
      secretConfigured: Boolean(rec?.secretEncrypted),
    };
    return this.publicAgent(node, rec, derived, { nodeOnline: false });
  }

  async refreshAgent(nodeOrId: any, localPort?: number): Promise<PlayitAgentView> {
    const node = typeof nodeOrId === 'string'
      ? await prisma.node.findUnique({ where: { id: nodeOrId } })
      : nodeOrId;
    if (!node) throw new NotFoundException('Node not found');
    let rec = await prisma.playitAgent.findUnique({ where: { nodeId: node.id } });

    if (!this.isNodeOnline(node)) {
      const message = node.maintenance
        ? `Node "${node.name}" is in maintenance mode.`
        : `Node "${node.name}" is offline. No heartbeat in the last 2 minutes.`;
      if (rec) {
        rec = await prisma.playitAgent.update({
          where: { id: rec.id },
          data: { status: 'offline', lastCheckAt: new Date(), lastError: message, providerReachable: null },
        });
      }
      return this.offlineView(node, rec, message);
    }

    let live: any;
    try {
      live = await this.agent.playitStatus(node.id, localPort);
    } catch (e: any) {
      const message = `Agent unavailable: ${this.sanitize(e?.message ?? e) ?? 'the node agent did not answer'}`;
      if (rec) {
        rec = await prisma.playitAgent.update({
          where: { id: rec.id },
          data: { status: 'offline', lastCheckAt: new Date(), lastError: message, providerReachable: null },
        });
      }
      return this.offlineView(node, rec, message);
    }

    const derived = this.deriveAgent(rec, live);
    const saved = await this.persistAgent(node, rec, derived);
    return this.publicAgent(node, saved, derived, { nodeOnline: true, live });
  }

  /**
   * Runs the live status + local port check + optional public Minecraft test on
   * the node that hosts the server. Updates the stored agent state.
   */
  async checkLive(node: any, payload: { localPort?: number; protocol?: string; publicHost?: string; publicPort?: number }) {
    let rec = await prisma.playitAgent.findUnique({ where: { nodeId: node.id } });
    if (!this.isNodeOnline(node)) {
      return { nodeOnline: false, agent: await this.refreshAgent(node), live: null as any };
    }
    let live: any;
    try {
      live = await this.agent.playitTest(node.id, {
        localPort: payload.localPort,
        protocol: payload.protocol ?? 'tcp',
        publicHost: payload.publicHost || undefined,
        publicPort: payload.publicPort || undefined,
      });
    } catch (e: any) {
      const message = `Agent unavailable: ${this.sanitize(e?.message ?? e) ?? 'the node agent did not answer'}`;
      const derived: DerivedAgent = {
        status: 'offline',
        statusLabel: AGENT_STATUS_LABEL.offline,
        lastError: message,
        providerReachable: null,
        tunnelCount: rec?.tunnelCount ?? null,
        installed: Boolean(rec?.secretEncrypted),
        secretConfigured: Boolean(rec?.secretEncrypted),
      };
      if (rec) {
        rec = await prisma.playitAgent.update({
          where: { id: rec.id },
          data: { status: 'offline', lastCheckAt: new Date(), lastError: message, providerReachable: null },
        });
      }
      return { nodeOnline: true, agent: this.publicAgent(node, rec, derived, { nodeOnline: true }), live: null as any };
    }
    const derived = this.deriveAgent(rec, live);
    const saved = await this.persistAgent(node, rec, derived);
    return { nodeOnline: true, agent: this.publicAgent(node, saved, derived, { nodeOnline: true, live }), live };
  }

  buildDiagnostics(input: { node: any; nodeOnline: boolean; server?: any; agent: PlayitAgentView; tunnel?: any | null; live?: any | null }): PlayitDiagnostic[] {
    const { node, nodeOnline, server, agent, tunnel, live } = input;
    const out: PlayitDiagnostic[] = [];
    const add = (d: PlayitDiagnostic) => {
      if (!out.some((x) => x.code === d.code)) out.push(d);
    };

    if (!nodeOnline) {
      add({
        code: 'NODE_OFFLINE',
        severity: 'error',
        title: 'Node offline',
        message: `Node "${node?.name ?? 'unknown'}" has not sent a heartbeat in the last 2 minutes.`,
        action: 'Start silentagent on the node host and wait for the next heartbeat.',
      });
    } else {
      if (agent.status === 'offline') {
        add({
          code: 'AGENT_UNAVAILABLE',
          severity: 'error',
          title: 'Agent unavailable',
          message: agent.lastError || `The panel could not reach the node agent on ${node?.name ?? 'the node'}.`,
          action: 'Check that silentagent is running on the node and that port 8443 is reachable from the panel.',
        });
      }
      if (agent.status === 'not_configured') {
        add({
          code: 'ACCOUNT_CLAIM_INCOMPLETE',
          severity: 'warning',
          title: 'PlayIt agent not installed',
          message: `No PlayIt agent is installed on node "${node?.name ?? ''}". The agent must run on the node that hosts Minecraft, not on the panel server.`,
          action: `Open ${PLAYIT_SETUP_URL}, generate a Docker agent secret key, then paste it in the server's Connectivity → Playit section and click Add agent.`,
        });
      }
      if (agent.status === 'claim_required') {
        add({
          code: 'ACCOUNT_CLAIM_INCOMPLETE',
          severity: 'warning',
          title: 'Account claim incomplete',
          message: 'The PlayIt agent is installed but has no secret key, so it cannot connect to your Playit account.',
          action: `Open ${PLAYIT_SETUP_URL}, sign in, generate a Docker agent secret key, then paste it in the server's Connectivity → Playit section and click Add agent.`,
        });
      }
      if (agent.status === 'configuration_error') {
        add({
          code: 'AGENT_CONFIGURATION_ERROR',
          severity: 'error',
          title: 'Agent configuration error',
          message: agent.lastError || 'PlayIt rejected the agent secret key.',
          action: 'Generate a new agent secret key in the PlayIt dashboard and install it on the node again.',
        });
      }
      if (agent.status === 'connecting') {
        add({
          code: 'AGENT_CONNECTING',
          severity: 'info',
          title: 'Agent connecting',
          message: 'The PlayIt agent process is running, but it has not reported a connected session yet.',
          action: 'Wait a few seconds and test again. If it stays here, check the node logs (docker logs silentpanel-playit).',
        });
      }
      if (agent.providerReachable === false) {
        add({
          code: 'PROVIDER_UNAVAILABLE',
          severity: 'error',
          title: 'Provider unavailable',
          message: `Node "${node?.name ?? ''}" cannot reach playit.gg on TCP 443.`,
          action: 'Allow outbound HTTPS/WSS (TCP 443) and DNS from the node, then test again.',
        });
      }
    }

    if (tunnel && (tunnel.edition !== 'java' || tunnel.protocol !== 'tcp')) {
      add({
        code: 'UNSUPPORTED_PROTOCOL',
        severity: 'error',
        title: 'Unsupported protocol or platform',
        message: `This panel supports Playit Minecraft Java tunnels over TCP. ${String(tunnel.edition ?? '')} / ${String(tunnel.protocol ?? '')} is not managed here.`,
        action: 'Use a Minecraft Java (TCP) tunnel for Java servers. A Java tunnel does not support Bedrock clients.',
      });
    }

    if (server) {
      if (server.state !== 'running') {
        add({
          code: 'LOCAL_SERVER_NOT_LISTENING',
          severity: 'error',
          title: 'Local Minecraft server not listening',
          message: `Server "${server.name}" is ${server.state}. Nothing is listening on the local port while the server is stopped.`,
          action: 'Start the server, wait for it to finish loading, then test the connection again.',
        });
      } else if (tunnel && live && live.localReachable === false) {
        add({
          code: 'LOCAL_SERVER_NOT_LISTENING',
          severity: 'error',
          title: 'Local Minecraft server not listening',
          message: `Nothing answered on the node host at 127.0.0.1:${tunnel.localPort}, so the PlayIt agent has no local server to forward to.`,
          action: 'Check the server port and allocation, and confirm the server is running.',
        });
      }
    }

    if (tunnel) {
      if (!tunnel.hostname || !tunnel.port) {
        add({
          code: 'PUBLIC_ENDPOINT_PENDING',
          severity: 'warning',
          title: 'Public endpoint not assigned yet',
          message: 'No public hostname and port have been confirmed for this server.',
          action: `Create a tunnel in the Playit dashboard (${PLAYIT_TUNNELS_URL}) and enter its public address here.`,
        });
      } else if (agent.status === 'online' && live?.localReachable && live?.minecraft?.supported && !live?.minecraft?.reachable) {
        add({
          code: 'TUNNEL_CONNECTED_SERVER_UNREACHABLE',
          severity: 'error',
          title: 'Tunnel connected but server unreachable',
          message: `The PlayIt agent is online, but ${tunnel.hostname}:${tunnel.port} did not answer as a Minecraft server.`,
          action: `Set the tunnel origin to 127.0.0.1:${tunnel.localPort} on node "${node?.name ?? ''}" and use the Minecraft Java (TCP) tunnel type.`,
        });
      } else if (agent.status === 'online' && live?.minecraft?.supported === false) {
        add({
          code: 'PUBLIC_TEST_UNSUPPORTED',
          severity: 'warning',
          title: 'Public test not available for this protocol',
          message: live?.minecraft?.error || 'Automatic public reachability testing is only available for Minecraft Java (TCP).',
          action: 'Test from an external Minecraft client.',
        });
      }
    }

    return out;
  }

  async applyVerification(tunnel: any, node: any, agentView: PlayitAgentView, live: any, nodeOnline: boolean) {
    if (tunnel.status === 'deleted') return tunnel;
    const localReachable = Boolean(live?.localReachable);
    const mc = live?.minecraft ?? null;
    const agentOnline = agentView.status === 'online';
    const publicTest = Boolean(mc?.supported && mc?.reachable);
    let status: any = 'pending';
    let lastError: string | null = null;

    if (!nodeOnline) {
      lastError = `Node "${node.name}" is offline.`;
      status = 'pending';
    } else if (agentView.status === 'not_configured' || agentView.status === 'claim_required') {
      lastError = agentView.lastError || 'PlayIt agent is not ready on the node.';
      status = 'pending';
    } else if (agentView.status === 'configuration_error') {
      lastError = agentView.lastError || 'PlayIt agent configuration error.';
      status = 'error';
    } else if (agentView.status !== 'online') {
      lastError = agentView.lastError || 'PlayIt agent is not connected yet.';
      status = 'pending';
    } else if (!localReachable) {
      lastError = `Local Minecraft port ${tunnel.localPort} is not reachable from the node agent. Start the server and check its port.`;
      status = 'error';
    } else if (!mc?.supported) {
      lastError = mc?.error || 'Automatic public reachability test is not supported for this protocol.';
      status = 'pending';
    } else if (!publicTest) {
      lastError = `PlayIt agent is online, but the public address did not reach Minecraft: ${mc?.error || 'connection failed'}. Check that the tunnel origin is 127.0.0.1:${tunnel.localPort} and that the tunnel type is Minecraft Java (TCP).`;
      status = 'error';
    } else {
      status = 'active';
      lastError = null;
    }

    return prisma.tunnel.update({
      where: { id: tunnel.id },
      data: {
        status,
        tunnelOnline: agentOnline,
        serverReachable: Boolean(publicTest && localReachable),
        verified: status === 'active',
        lastCheckAt: new Date(),
        lastError,
      },
    });
  }

  async verifyTunnel(tunnel: any, server: any, node: any) {
    if (tunnel.status === 'deleted') {
      return { tunnel, agent: null as any, live: null as any, diagnostics: [] as PlayitDiagnostic[] };
    }
    const res = await this.checkLive(node, {
      localPort: tunnel.localPort,
      protocol: tunnel.protocol,
      publicHost: tunnel.hostname,
      publicPort: tunnel.port,
    });
    const updated = await this.applyVerification(tunnel, node, res.agent, res.live, res.nodeOnline);
    const diagnostics = this.buildDiagnostics({
      node,
      nodeOnline: res.nodeOnline,
      server,
      agent: res.agent,
      tunnel: updated,
      live: res.live,
    });
    return { tunnel: updated, agent: res.agent, live: res.live, diagnostics };
  }

  shapeTunnel(t: any, agent?: PlayitAgentView | null) {
    const publicAddress = t.hostname && t.port ? `${t.hostname}:${t.port}` : null;
    let statusLabel = 'Pending verification';
    if (t.status === 'deleted') statusLabel = 'Removed';
    else if (agent && agent.status !== 'online') {
      if (agent.status === 'not_configured' || agent.status === 'claim_required') statusLabel = 'Agent not ready';
      else if (agent.status === 'configuration_error') statusLabel = 'Agent configuration error';
      else if (agent.status === 'connecting') statusLabel = 'Agent connecting';
      else statusLabel = 'Agent offline';
    } else if (t.status === 'active' && t.verified) statusLabel = 'Online & verified';
    else if (t.status === 'error') statusLabel = 'Error';
    else if (t.tunnelOnline && !t.verified) statusLabel = 'Not verified';
    return {
      id: t.id,
      serverId: t.serverId,
      agentId: t.agentId ?? null,
      provider: t.provider,
      name: t.name ?? null,
      hostname: t.hostname,
      port: t.port,
      localPort: t.localPort,
      protocol: t.protocol ?? 'tcp',
      edition: t.edition ?? 'java',
      status: t.status,
      statusLabel,
      publicAddress,
      tunnelOnline: Boolean(t.tunnelOnline),
      serverReachable: Boolean(t.serverReachable),
      verified: Boolean(t.verified),
      lastCheckAt: t.lastCheckAt ?? null,
      lastError: t.lastError ?? null,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      agentStatus: agent?.status ?? null,
    };
  }

  async installAgent(nodeId: string, secretKey: string, userId?: string): Promise<PlayitAgentView> {
    const key = String(secretKey ?? '').trim();
    if (key.length < 8 || key.length > 500 || /\s/.test(key)) {
      throw new BadRequestException('Paste a valid Playit agent secret key with no spaces or line breaks.');
    }
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node) throw new NotFoundException('Node not found');
    if (!this.isNodeOnline(node)) {
      throw new BadRequestException(`Node "${node.name}" is offline. The Playit agent is installed on the node, so the node must be online.`);
    }
    try {
      await this.agent.playitInstall(node.id, key);
    } catch (e: any) {
      throw new BadRequestException(`Could not install the Playit agent on node "${node.name}": ${this.sanitize(e?.message ?? e)}`);
    }
    const secretEncrypted = encryptSecret(key);
    await prisma.playitAgent.upsert({
      where: { nodeId: node.id },
      update: { secretEncrypted, status: 'connecting', lastError: null, providerReachable: null },
      create: { nodeId: node.id, secretEncrypted, status: 'connecting' },
    });
    await prisma.auditLog.create({
      data: {
        userId: userId ?? null,
        action: 'playit.agent.install',
        resource: 'node',
        resourceId: node.id,
        metadata: { provider: 'playit', method: 'docker' },
      },
    }).catch(() => {});
    return this.refreshAgent(node);
  }

  async removeAgent(nodeId: string, confirm: boolean, userId?: string): Promise<PlayitAgentView> {
    if (!confirm) throw new BadRequestException('Confirmation is required to remove the Playit agent from a node.');
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node) throw new NotFoundException('Node not found');
    if (!this.isNodeOnline(node)) {
      throw new BadRequestException(`Node "${node.name}" is offline. Bring the node online before removing the Playit agent.`);
    }
    try {
      await this.agent.playitRemove(node.id);
    } catch (e: any) {
      throw new BadRequestException(`Could not remove the Playit agent from node "${node.name}": ${this.sanitize(e?.message ?? e)}`);
    }
    const rec = await prisma.playitAgent.findUnique({ where: { nodeId: node.id } });
    if (rec) {
      await prisma.playitAgent.update({
        where: { id: rec.id },
        data: { secretEncrypted: null, status: 'not_configured', lastError: null, tunnelCount: 0, providerReachable: null },
      });
      await prisma.tunnel.updateMany({
        where: { agentId: rec.id, status: { not: 'deleted' } },
        data: {
          tunnelOnline: false,
          serverReachable: false,
          verified: false,
          status: 'pending',
          lastError: 'Playit agent was removed from the node.',
        },
      });
    }
    await prisma.auditLog.create({
      data: {
        userId: userId ?? null,
        action: 'playit.agent.remove',
        resource: 'node',
        resourceId: node.id,
        metadata: { provider: 'playit' },
      },
    }).catch(() => {});
    return this.refreshAgent(node);
  }
}
