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

  async resolveDestination(server: any): Promise<DomainDestination> {
    const settings: any = server.settings ?? {};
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
        port: Number(tunnel.port) || 25565, localAddress, warnings,
        reason: tunnel.verified && tunnel.tunnelOnline
          ? (serverRunning ? null : `The server is ${server.state}. Start the server before players join.`)
          : `The Playit tunnel is not verified yet (${tunnel.statusLabel ?? tunnel.status}). ${tunnel.lastError ?? 'Check the tunnel in Connectivity & Playit.'}`,
      };
    }

    const candidateRaw = String(server.node?.publicAddress || server.node?.hostname || '').trim().toLowerCase();
    const hasDirectAddress = Boolean(candidateRaw) && server.node?.connectionMode === 'direct';
    if (!hasDirectAddress) {
      return {
        method, configured: false, ready: false, recordType: null, content: null, targetHost: null,
        port: primary?.port ?? null, localAddress, warnings,
        reason: 'This node is not publicly reachable directly (outbound-only or no public address). Cloudflare DNS only maps a name; it does not create a public IP or tunnel. Configure a Playit tunnel or set a direct public address on the node first.',
      };
    }
    const recordType: 'A' | 'AAAA' | 'CNAME' = isIPv4(candidateRaw) ? 'A' : isIPv6(candidateRaw) ? 'AAAA' : 'CNAME';
    const port = Number(primary?.port ?? 25565);
    if (!nodeOnline) warnings.push(`Node "${server.node.name}" is offline. Players cannot join until the node is online.`);
    if (!serverRunning) warnings.push(`The Minecraft server is ${server.state}. Players cannot join until it is running.`);
    if (recordType === 'CNAME') warnings.push('The node address is a hostname, so the record is a CNAME. Confirm that the hostname resolves to the node public IP.');
    warnings.push('The panel cannot test inbound reachability for direct nodes. Test the join address from a real Minecraft client.');
    return {
      method, configured: true, ready: nodeOnline && serverRunning, recordType, content: candidateRaw,
      targetHost: recordType === 'CNAME' ? candidateRaw : null, port, localAddress, warnings,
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

  async connect(serverId: string, body: { hostname?: string; subdomain?: string; domain?: string; proxied?: boolean }, userId: string, isAdmin: boolean) {
    const server = await this.loadServer(serverId, userId, isAdmin);
    const connected = await this.tokenConnected(userId);
    if (!connected) throw new BadRequestException('Connect a scoped Cloudflare API token first.');
    let rawHost = String(body?.hostname ?? '').trim();
    if (!rawHost && body?.subdomain && body?.domain) rawHost = `${body.subdomain}.${body.domain}`;
    const hostname = normalizeDomainHost(rawHost);
    const zone = await this.cf.zoneForHost(userId, hostname);
    if (!zone) throw new BadRequestException(`No Cloudflare zone accessible with this token matches ${hostname}. Verify access before creating DNS records.`);

    const destination = await this.resolveDestination(server);
    if (!destination.configured || !destination.recordType || !destination.content) {
      throw new BadRequestException(`${destination.reason ?? 'No working connection method is configured.'} Cloudflare DNS does not create a public IP or tunnel, so the custom domain cannot be joined until a connection method is ready.`);
    }
    const warnings = [...destination.warnings];
    let proxied = false;
    if (body?.proxied) {
      warnings.push('Cloudflare proxy (orange cloud) only proxies HTTP/HTTPS traffic. Minecraft uses TCP, so the record was saved as DNS only.');
    }

    const dnsBody: any = { type: destination.recordType, name: hostname, content: destination.content, ttl: 1, proxied };
    const main = await this.cf.upsertDnsRecord(userId, zone.id, dnsBody);

    let srvRecordId: string | null = null;
    let srvTarget: string | null = null;
    const port = destination.port;
    if (destination.targetHost && port && port !== 25565) {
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
          target: destination.targetHost,
          weight: 5,
          priority: 0,
        },
      });
      srvRecordId = srv.record?.id ?? null;
      srvTarget = destination.targetHost;
    }

    const joinable = Boolean(destination.ready && server.state === 'running');
    const joinAddress = port && port !== 25565 ? `${hostname}:${port}` : hostname;
    const domain = await prisma.serverDomain.upsert({
      where: { serverId },
      update: {
        userId, hostname, zoneId: zone.id, zoneName: zone.name,
        recordType: destination.recordType, recordContent: destination.content, recordId: main.record?.id ?? null,
        srvRecordId, srvTarget, proxied: false,
        status: joinable ? 'active' : 'pending',
        joinable,
        joinAddress,
        lastError: destination.reason,
        lastCheckedAt: new Date(),
      },
      create: {
        serverId, userId, hostname, zoneId: zone.id, zoneName: zone.name,
        recordType: destination.recordType, recordContent: destination.content, recordId: main.record?.id ?? null,
        srvRecordId, srvTarget, proxied: false,
        status: joinable ? 'active' : 'pending',
        joinable,
        joinAddress,
        lastError: destination.reason,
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
        ? `DNS record created. Join address: ${joinAddress}`
        : `DNS record created, but the server is not joinable yet: ${destination.reason ?? 'the underlying connection is not ready.'} Do not share this address until the connection method is ready.`,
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
    const joinable = Boolean(recordOk && destination.ready && server.state === 'running');
    const updated = await prisma.serverDomain.update({
      where: { id: domain.id },
      data: {
        recordId: main.id,
        recordContent: String(main.content ?? main.data?.target ?? domain.recordContent ?? ''),
        srvRecordId,
        status: joinable ? 'active' : recordOk ? 'pending' : 'error',
        joinable,
        lastCheckedAt: new Date(),
        lastError: joinable ? null : !recordOk ? 'DNS record points to a different destination than the configured connection.' : destination.reason,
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
