import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import { CloudflareService } from '../integrations/cloudflare.service';
import { IntegrationsService } from '../integrations/integrations.service';
import { effectiveNodeStatus } from '../nodes/node-status';

const HOST_PATTERN = /^(?=.{3,255}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

function normalizeDomainHost(value: unknown): string {
  let host = String(value ?? '').trim().toLowerCase();
  host = host.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '');
  if (!host || host.length > 253 || !HOST_PATTERN.test(host)) {
    throw new BadRequestException('Enter a valid subdomain such as play.example.com (letters, numbers and hyphens only).');
  }
  return host;
}

function isIPv4(value: string) {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return false;
  if (!value.split('.').every((p) => Number(p) >= 0 && Number(p) <= 255)) return false;
  return !['0.0.0.0', '127.0.0.1'].includes(value);
}

function isIPv6(value: string) {
  return value.includes(':') && !value.includes(' ') && /^[0-9a-fA-F:]+$/.test(value) && value !== '::1';
}

// Accept a public IP address or a full hostname as a DNS target. Short VPS
// names such as "papaya" are rejected because they are not valid DNS targets.
function parseTarget(value: unknown): { recordType: 'A' | 'AAAA' | 'CNAME'; content: string; targetHost: string | null } | null {
  const raw = String(value ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '');
  if (!raw) return null;
  if (isIPv4(raw)) return { recordType: 'A', content: raw, targetHost: null };
  if (isIPv6(raw)) return { recordType: 'AAAA', content: raw, targetHost: null };
  if (HOST_PATTERN.test(raw)) return { recordType: 'CNAME', content: raw, targetHost: raw };
  return null;
}

export interface DomainDestination {
  method: 'direct' | 'playit';
  configured: boolean;
  ready: boolean;
  recordType: 'A' | 'AAAA' | 'CNAME' | null;
  content: string | null;
  targetHost: string | null;
  port: number | null;
  localAddress: string | null;
  reason: string | null;
  warnings: string[];
}

@Injectable()
export class ServerDomainsService {
  constructor(
    private readonly cf: CloudflareService,
    private readonly integrations: IntegrationsService,
  ) {}

  private async loadServer(serverId: string, userId: string, isAdmin: boolean) {
    const server = await prisma.server.findUnique({
      where: { id: serverId },
      include: {
        node: true,
        allocations: true,
        tunnels: { where: { status: { not: 'deleted' } }, orderBy: [{ verified: 'desc' }, { createdAt: 'desc' }] },
        customDomain: true,
      },
    });
    if (!server) throw new NotFoundException('Server not found');
    if (!isAdmin && server.ownerId !== userId) throw new ForbiddenException('Not allowed');
    return server;
  }

  private async tokenConnected(userId: string) {
    const rec = await this.integrations.get(userId, 'cloudflare');
    return Boolean(rec?.encryptedData);
  }

  private domainPort(domain: any): number | null {
    const join = String(domain?.joinAddress ?? '');
    const match = join.match(/:(\d{1,5})$/);
    if (match) {
      const p = Number(match[1]);
      if (Number.isInteger(p) && p >= 1 && p <= 65535) return p;
    }
    return null;
  }

  async resolveDestination(server: any): Promise<DomainDestination> {
    const settings: any = server.settings ?? {};
    const savedPort = this.domainPort(server.customDomain);
    const method: 'direct' | 'playit' = settings?.network?.connectionMethod === 'playit' ? 'playit' : 'direct';
    const nodeOnline = effectiveNodeStatus(server.node) === 'online';
    const serverRunning = server.state === 'running';
    const primary = (server.allocations ?? []).find((a: any) => a.id === server.primaryAllocationId) ?? (server.allocations ?? [])[0] ?? null;
    const localAddress = primary ? `${primary.ip}:${primary.port}` : null;
    const warnings: string[] = [];

    if (method === 'playit') {
      const tunnel = (server.tunnels ?? [])[0];
      if (!tunnel || !tunnel.hostname || !tunnel.port) {
        return {
          method, configured: false, ready: false, recordType: null, content: null, targetHost: null,
          port: null, localAddress, warnings,
          reason: 'Playit.gg is the selected connection method, but no Playit tunnel is associated with this server yet. Add a tunnel in Connectivity & Playit first.',
        };
      }
      if (tunnel.status === 'deleted' || !tunnel.verified || !tunnel.tunnelOnline) {
        warnings.push('Cloudflare DNS maps a name to the Playit hostname. It does not create the Playit tunnel itself. The tunnel must be online and verified before players can join.');
      }
      if (!serverRunning) warnings.push(`The Minecraft server is ${server.state}. Players cannot join until it is running.`);
      return {
        method, configured: true, ready: Boolean(tunnel.verified && tunnel.tunnelOnline),
        recordType: 'CNAME', content: String(tunnel.hostname).toLowerCase(), targetHost: String(tunnel.hostname).toLowerCase(),
        port: savedPort ?? (Number(tunnel.port) || 25565), localAddress, warnings,
        reason: tunnel.verified && tunnel.tunnelOnline
          ? (serverRunning ? null : `The server is ${server.state}. Start the server before players join.`)
          : `The Playit tunnel is not verified yet (${tunnel.statusLabel ?? tunnel.status}). ${tunnel.lastError ?? 'Check the tunnel in Connectivity & Playit.'}`,
      };
    }

    // Auto target must be a real public IP address (node public address or
    // allocation IP). Never use the VPS hostname or a short VPS name as the
    // automatic target; a hostname target can still be entered manually.
    const candidates = [server.node?.publicAddress, primary?.ip];
    let chosen: ReturnType<typeof parseTarget> = null;
    for (const value of candidates) {
      const parsed = parseTarget(value);
      if (parsed && parsed.recordType !== 'CNAME') { chosen = parsed; break; }
    }
    const hasDirectAddress = Boolean(chosen) && server.node?.connectionMode === 'direct';
    if (!hasDirectAddress || !chosen) {
      return {
        method, configured: false, ready: false, recordType: null, content: null, targetHost: null,
        port: primary?.port ?? null, localAddress, warnings,
        reason: 'This node has no usable public IP for a direct DNS record (outbound-only, no public address, or only a local VPS name). Select a target below or enter the server IP manually. Cloudflare DNS does not create a public IP or tunnel.',
      };
    }
    const recordType = chosen.recordType;
    const candidateRaw = chosen.content;
    const targetHost = chosen.targetHost;
    const port = savedPort ?? Number(primary?.port ?? 25565);
    if (!nodeOnline) warnings.push(`Node "${server.node.name}" is offline. Players cannot join until the node is online.`);
    if (!serverRunning) warnings.push(`The Minecraft server is ${server.state}. Players cannot join until it is running.`);
    if (recordType === 'CNAME') warnings.push('The node address is a hostname, so the record is a CNAME. Confirm that the hostname resolves to the node public IP.');
    warnings.push('The panel cannot test inbound reachability for direct nodes. Test the join address from a real Minecraft client.');
    return {
      method, configured: true, ready: nodeOnline && serverRunning, recordType, content: candidateRaw,
      targetHost, port, localAddress, warnings,
      reason: nodeOnline && serverRunning ? null : !nodeOnline ? `Node "${server.node.name}" is offline.` : `The server is ${server.state}. Start the server before players join.`,
    };
  }

  private shapeDomain(domain: any) {
    if (!domain) return null;
    return {
      id: domain.id,
      hostname: domain.hostname,
      zoneId: domain.zoneId,
      zoneName: domain.zoneName,
      recordType: domain.recordType,
      recordContent: domain.recordContent,
      recordId: domain.recordId,
      srvRecordId: domain.srvRecordId,
      srvTarget: domain.srvTarget,
      proxied: domain.proxied,
      status: domain.status,
      joinable: domain.joinable,
      joinAddress: domain.joinAddress,
      lastError: domain.lastError,
      lastCheckedAt: domain.lastCheckedAt,
      updatedAt: domain.updatedAt,
    };
  }

  async status(serverId: string, userId: string, isAdmin: boolean) {
    const server = await this.loadServer(serverId, userId, isAdmin);
    const destination = await this.resolveDestination(server);
    const connected = await this.tokenConnected(userId);
    let zones: any[] | null = null;
    let cloudflareError: string | null = null;
    if (connected) {
      try {
        zones = (await this.cf.zones(userId)).map((z: any) => ({ id: z.id, name: z.name, status: z.status }));
      } catch (e: any) {
        cloudflareError = e?.message ?? 'Could not reach Cloudflare with the saved token.';
      }
    }
    const domain = server.customDomain;
    const joinable = Boolean(domain?.joinable && destination.ready && server.state === 'running');
    const warnings = [...destination.warnings];
    // Targets the user can pick in the DNS form: server/node IPs and Playit tunnels.
    const primaryAlloc = (server.allocations ?? []).find((a: any) => a.id === server.primaryAllocationId) ?? (server.allocations ?? [])[0] ?? null;
    const primaryPort = Number(primaryAlloc?.port ?? 25565);
    const targets: { value: string; type: 'A' | 'AAAA' | 'CNAME'; port: number; label: string; source: string }[] = [];
    const addTarget = (value: any, port: number, label: string, source: string) => {
      const parsed = parseTarget(value);
      if (!parsed) return;
      if (targets.some((item) => item.value === parsed.content && item.port === port)) return;
      targets.push({ value: parsed.content, type: parsed.recordType, port, label, source });
    };
    const savedPort = this.domainPort(domain) ?? primaryPort;
    addTarget(server.node?.publicAddress, savedPort, 'Node public IP', 'node');
    addTarget(primaryAlloc?.ip, savedPort, 'Server allocation IP', 'allocation');
    for (const tunnel of server.tunnels ?? []) {
      if (tunnel.hostname) addTarget(tunnel.hostname, Number(tunnel.port) || 25565, `Playit tunnel${tunnel.verified ? '' : ' (not verified)'}`, 'playit');
    }
    if (!connected) warnings.push('Connect a scoped Cloudflare API token (Zone:Read and DNS:Edit) to manage DNS records for this server.');
    if (destination.configured && destination.port && destination.port !== 25565) {
      warnings.push(`This server uses port ${destination.port} (not 25565). An SRV record is managed for ${domain?.hostname ?? 'your subdomain'} when a hostname destination is available, and the join address includes the port.`);
    }
    return {
      serverId,
      connected,
      tokenConfigured: connected,
      cloudflareError,
      zones,
      domain: this.shapeDomain(domain),
      connection: destination,
      targets,
      savedPort,
      // An old record may contain a short VPS name such as "papaya", which is
      // not a valid DNS target. The UI shows a one-click repair for it.
      needsRepair: Boolean(domain && !parseTarget(domain.recordContent)),
      joinable,
      joinAddress: domain?.joinAddress ?? null,
      srvRequired: Boolean(destination.port && destination.port !== 25565),
      warnings,
      tokenPermissions: ['Zone:Read', 'DNS:Edit'],
      setupNote: 'Cloudflare DNS only maps a name to an address or hostname. It does not create a public IP, port forward or tunnel. A working connection method (direct public address or verified Playit tunnel) must exist first.',
    };
  }

  async saveToken(serverId: string, apiToken: string, userId: string, isAdmin: boolean) {
    await this.loadServer(serverId, userId, isAdmin);
    const token = String(apiToken ?? '').trim();
    if (!token) throw new BadRequestException('Cloudflare API token is required.');
    await this.cf.verifyToken(token);
    const zones = await this.cf.zonesWithToken(token);
    await this.integrations.save(userId, 'cloudflare', token);
    return {
      connected: true,
      tokenConfigured: true,
      zones: (zones ?? []).map((z: any) => ({ id: z.id, name: z.name, status: z.status })),
      message: 'Cloudflare token verified and saved encrypted. The token is never returned by the API.',
    };
  }

  async disconnectToken(serverId: string, userId: string, isAdmin: boolean) {
    const server = await this.loadServer(serverId, userId, isAdmin);
    await this.integrations.remove(userId, 'cloudflare');
    if (server.customDomain) {
      await prisma.serverDomain.update({
        where: { id: server.customDomain.id },
        data: { status: 'pending', joinable: false, lastError: 'Cloudflare account disconnected. Reconnect a token to check or update DNS.' },
      }).catch(() => {});
    }
    return { connected: false, tokenConfigured: false, message: 'Cloudflare account disconnected. DNS records already created in Cloudflare are not deleted.' };
  }

  async listZones(serverId: string, userId: string, isAdmin: boolean) {
    await this.loadServer(serverId, userId, isAdmin);
    const zones = await this.cf.zones(userId);
    return zones.map((z: any) => ({ id: z.id, name: z.name, status: z.status }));
  }

  async verifyZone(serverId: string, hostnameInput: string, userId: string, isAdmin: boolean) {
    await this.loadServer(serverId, userId, isAdmin);
    const hostname = normalizeDomainHost(hostnameInput);
    const zone = await this.cf.zoneForHost(userId, hostname);
    if (!zone) throw new BadRequestException(`No Cloudflare zone accessible with this token matches ${hostname}. Check the token scope and that the domain is in the same Cloudflare account.`);
    return { hostname, zoneId: zone.id, zoneName: zone.name, zoneStatus: zone.status ?? null, accessible: true };
  }

  async connect(serverId: string, body: { hostname?: string; subdomain?: string; domain?: string; proxied?: boolean; target?: string; port?: number | string }, userId: string, isAdmin: boolean) {
    const server = await this.loadServer(serverId, userId, isAdmin);
    const connected = await this.tokenConnected(userId);
    if (!connected) throw new BadRequestException('Connect a scoped Cloudflare API token first.');
    let rawHost = String(body?.hostname ?? '').trim();
    if (!rawHost && body?.subdomain && body?.domain) rawHost = `${body.subdomain}.${body.domain}`;
    const hostname = normalizeDomainHost(rawHost);
    const zone = await this.cf.zoneForHost(userId, hostname);
    if (!zone) throw new BadRequestException(`No Cloudflare zone accessible with this token matches ${hostname}. Verify access before creating DNS records.`);

    const destination = await this.resolveDestination(server);
    const customRaw = String(body?.target ?? '').trim();
    const customTarget = customRaw ? parseTarget(customRaw) : null;
    if (customRaw && !customTarget) {
      throw new BadRequestException('Enter a valid public IPv4/IPv6 address or a full hostname such as mc.example.com. Short VPS names are not valid DNS targets.');
    }
    if (!customTarget && (!destination.configured || !destination.recordType || !destination.content)) {
      throw new BadRequestException(`${destination.reason ?? 'No working connection method is configured.'} Pick a DNS target or enter the server IP directly.`);
    }
    const recordType = customTarget?.recordType ?? destination.recordType!;
    const content = customTarget?.content ?? destination.content!;
    const targetHost = customTarget ? customTarget.targetHost : destination.targetHost;

    // Priority: the port sent by the user, then the previously chosen port on
    // this domain, then the automatic connection port.
    const savedPort = this.domainPort(server.customDomain);
    let port = savedPort ?? destination.port;
    if (body?.port !== undefined && body?.port !== null && String(body.port).trim() !== '') {
      const parsedPort = Number(body.port);
      if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
        throw new BadRequestException('Port must be a number between 1 and 65535.');
      }
      port = parsedPort;
    }
    if (!port) port = Number(body?.port ?? 25565);

    const warnings = [...destination.warnings];
    if (customTarget) {
      warnings.push(`The DNS record points to the target you selected (${content}${port !== 25565 ? `:${port}` : ''}). Confirm that this address and port reach the Minecraft server.`);
    }
    let proxied = false;
    if (body?.proxied) {
      warnings.push('Cloudflare proxy (orange cloud) only proxies HTTP/HTTPS traffic. Minecraft uses TCP, so the record was saved as DNS only.');
    }

    const dnsBody: any = { type: recordType, name: hostname, content, ttl: 1, proxied };
    const main = await this.cf.upsertDnsRecord(userId, zone.id, dnsBody);

    let srvRecordId: string | null = null;
    let srvTarget: string | null = null;
    if (targetHost && port && port !== 25565) {
      const srvName = `_minecraft._tcp.${hostname}`;
      const srv = await this.cf.upsertDnsRecord(userId, zone.id, {
        type: 'SRV',
        name: srvName,
        ttl: 1,
        data: {
          name: hostname,
          port,
          proto: '_tcp',
          service: '_minecraft',
          target: targetHost,
          weight: 5,
          priority: 0,
        },
      });
      srvRecordId = srv.record?.id ?? null;
      srvTarget = targetHost;
    }

    const connectionReady = customTarget ? true : destination.ready;
    const joinable = Boolean(connectionReady && server.state === 'running');
    const lastError = joinable ? null : (server.state === 'running' ? destination.reason : `The server is ${server.state}. Start the server before players join.`);
    const joinAddress = port && port !== 25565 ? `${hostname}:${port}` : hostname;
    const domain = await prisma.serverDomain.upsert({
      where: { serverId },
      update: {
        userId, hostname, zoneId: zone.id, zoneName: zone.name,
        recordType, recordContent: content, recordId: main.record?.id ?? null,
        srvRecordId, srvTarget, proxied: false,
        status: joinable ? 'active' : 'pending',
        joinable,
        joinAddress,
        lastError,
        lastCheckedAt: new Date(),
      },
      create: {
        serverId, userId, hostname, zoneId: zone.id, zoneName: zone.name,
        recordType, recordContent: content, recordId: main.record?.id ?? null,
        srvRecordId, srvTarget, proxied: false,
        status: joinable ? 'active' : 'pending',
        joinable,
        joinAddress,
        lastError,
        lastCheckedAt: new Date(),
      },
    });

    if (joinable) {
      const settings: any = server.settings ?? {};
      await prisma.server.update({ where: { id: serverId }, data: { settings: { ...settings, joinAddress } } }).catch(() => {});
    }

    return {
      domain: this.shapeDomain(domain),
      recordResult: { created: main.created, updated: !main.created, id: main.record?.id ?? null },
      srvRecordId,
      joinable,
      joinAddress,
      warnings,
      connection: destination,
      message: joinable
        ? `DNS record created. ${recordType} ${hostname} → ${content}${port !== 25565 ? `, port ${port}` : ''}. Join address: ${joinAddress}`
        : `DNS record created (${recordType} ${hostname} → ${content}), but the server is not joinable yet: ${lastError ?? 'the server must be running.'} Do not share this address until the server is running.`,
    };
  }

  async verifyDns(serverId: string, userId: string, isAdmin: boolean) {
    const server = await this.loadServer(serverId, userId, isAdmin);
    const domain = server.customDomain;
    if (!domain) throw new BadRequestException('No custom domain is configured for this server.');
    if (!domain.zoneId) throw new BadRequestException('Cloudflare zone information is missing. Reconnect the domain.');
    const connected = await this.tokenConnected(userId);
    if (!connected) {
      await prisma.serverDomain.update({ where: { id: domain.id }, data: { status: 'error', joinable: false, lastError: 'Cloudflare account disconnected.', lastCheckedAt: new Date() } });
      throw new BadRequestException('Cloudflare account is disconnected. Reconnect a token to verify DNS.');
    }
    const records = await this.cf.listDns(userId, domain.zoneId);
    const main = records.find((r: any) => r.id === domain.recordId) ?? records.find((r: any) => r.type === domain.recordType && r.name === domain.hostname);
    if (!main) {
      const updated = await prisma.serverDomain.update({
        where: { id: domain.id },
        data: { status: 'error', joinable: false, recordId: null, lastCheckedAt: new Date(), lastError: 'DNS record was not found in the Cloudflare zone.' },
      });
      return { domain: this.shapeDomain(updated), verified: false, joinable: false, connection: await this.resolveDestination(server), message: 'DNS record was not found in the Cloudflare zone.' };
    }
    let srvRecordId = domain.srvRecordId;
    if (domain.srvRecordId) {
      const srv = records.find((r: any) => r.id === domain.srvRecordId);
      if (!srv) srvRecordId = null;
    }
    const destination = await this.resolveDestination(server);
    const recordOk = String(main.content ?? main.data?.target ?? '').toLowerCase() === String(domain.recordContent ?? '').toLowerCase();
    // A saved record with a target chosen by the user (not the automatic
    // destination) is valid once the server is running and DNS matches.
    const sameAsDestination = String(destination.content ?? '').toLowerCase() === String(domain.recordContent ?? '').toLowerCase()
      && destination.recordType === domain.recordType;
    const connectionReady = sameAsDestination ? destination.ready : true;
    const joinable = Boolean(recordOk && connectionReady && server.state === 'running');
    const updated = await prisma.serverDomain.update({
      where: { id: domain.id },
      data: {
        recordId: main.id,
        recordContent: String(main.content ?? main.data?.target ?? domain.recordContent ?? ''),
        srvRecordId,
        status: joinable ? 'active' : recordOk ? 'pending' : 'error',
        joinable,
        lastCheckedAt: new Date(),
        lastError: joinable ? null : !recordOk ? 'DNS record points to a different destination than the configured connection.' : (sameAsDestination ? destination.reason : `The server is ${server.state}. Start the server before players join.`),
      },
    });
    if (joinable && updated.joinAddress) {
      const settings: any = server.settings ?? {};
      await prisma.server.update({ where: { id: serverId }, data: { settings: { ...settings, joinAddress: updated.joinAddress } } }).catch(() => {});
    }
    return {
      domain: this.shapeDomain(updated),
      verified: recordOk,
      joinable,
      connection: destination,
      message: joinable ? 'DNS record verified and the connection is ready.' : `DNS record found, but the server is not joinable yet: ${updated.lastError ?? 'waiting for the connection method.'}`,
    };
  }

  async remove(serverId: string, userId: string, isAdmin: boolean) {
    const server = await this.loadServer(serverId, userId, isAdmin);
    const domain = server.customDomain;
    if (!domain) return { ok: true };
    const connected = await this.tokenConnected(userId);
    if (connected && domain.zoneId) {
      if (domain.srvRecordId) await this.cf.deleteDns(userId, domain.zoneId, domain.srvRecordId).catch(() => {});
      if (domain.recordId) await this.cf.deleteDns(userId, domain.zoneId, domain.recordId).catch(() => {});
    }
    await prisma.serverDomain.delete({ where: { id: domain.id } });
    return { ok: true, message: connected ? 'Custom domain configuration removed and DNS records deleted.' : 'Domain configuration removed. Reconnect Cloudflare to delete leftover DNS records.' };
  }
}
