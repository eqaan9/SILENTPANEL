import { Injectable, BadRequestException } from '@nestjs/common';
import { IntegrationsService } from '../integrations/integrations.service';

const PLAYIT_BASE = 'https://api.playit.gg';

@Injectable()
export class PlayitService {
  constructor(private readonly integrations: IntegrationsService) {}

  async getSecret(userId: string): Promise<string> {
    const rec = await this.integrations.get(userId, 'playit');
    if (!rec?.encryptedData) throw new BadRequestException('Playit not connected');
    return rec.encryptedData;
  }

  async agentId(secret: string): Promise<string> {
    const res = await fetch(`${PLAYIT_BASE}/v1/agents/rundata`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Agent-Key ${secret}` },
      body: JSON.stringify({}),
    });
    const data: any = await res.json();
    if (data?.status !== 'success' || !data?.data?.agent_id) {
      throw new BadRequestException(data?.data?.message ?? 'Playit agent lookup failed');
    }
    return data.data.agent_id;
  }

  async createTunnel(secret: string, name: string, localPort: number, protocol: 'tcp' | 'udp' | 'both' = 'tcp') {
    const agentId = await this.agentId(secret);
    const body = {
      name,
      protocol: { type: 'raw-ports', details: { port_type: protocol, port_count: 1, software_description: 'Minecraft' } },
      origin: { type: 'agent', data: { agent_id: agentId, config: { fields: [{ name: 'local_ip', value: '127.0.0.1' }, { name: 'local_port', value: String(localPort) }] } } },
      endpoint: { type: 'region', details: { region: 'global', port: null } },
      enabled: true,
    };
    const res = await fetch(`${PLAYIT_BASE}/v1/tunnels/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Agent-Key ${secret}` },
      body: JSON.stringify(body),
    });
    const data: any = await res.json();
    if (data?.status !== 'success' || !data?.data?.id) {
      throw new BadRequestException(data?.data?.message ?? 'Playit tunnel creation failed');
    }
    const tunnelId = data.data.id as string;
    // best-effort address lookup
    let hostname = tunnelId;
    let port = 0;
    try {
      const listRes = await fetch(`${PLAYIT_BASE}/v1/tunnels/list`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Agent-Key ${secret}` },
        body: JSON.stringify({}),
      });
      const listData: any = await listRes.json();
      const tunnels = listData?.data?.tunnels ?? listData?.data ?? [];
      const t = Array.isArray(tunnels) ? tunnels.find((x: any) => x.id === tunnelId) : null;
      if (t) {
        hostname = t.address ?? t.domain ?? t.hostname ?? t.tunnel_address ?? hostname;
        port = t.port ?? t.assigned_port ?? port;
      }
    } catch {
      // ignore
    }
    return { externalId: tunnelId, hostname, port };
  }

  async deleteTunnel(secret: string, externalId: string) {
    const res = await fetch(`${PLAYIT_BASE}/tunnels/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Agent-Key ${secret}` },
      body: JSON.stringify({ tunnel_id: externalId }),
    });
    const data: any = await res.json().catch(() => ({}));
    if (data?.status && data.status !== 'success' && data?.data?.message !== 'TunnelNotFound') {
      throw new BadRequestException(data?.data?.message ?? 'Playit tunnel deletion failed');
    }
  }
}