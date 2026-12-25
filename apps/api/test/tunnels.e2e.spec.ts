import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const BASE = process.env.API_URL ?? 'http://localhost:3001/api/v1';

async function verifyAdmin(token: string, email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/verify-admin`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data: any = await res.json();
  return data.adminToken;
}

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return;
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^DATABASE_URL=(.*)$/);
    if (m) process.env.DATABASE_URL = m[1].trim();
  }
}

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data: any = await res.json();
  return data.accessToken;
}

describe('Tunnels and Playit e2e', () => {
  let aliceToken: string;
  let bobToken: string;
  let adminToken: string;
  let adminTokenValue: string;
  let serverId: string;
  let nodeId: string;
  let localPort: number;
  let prisma: PrismaClient;

  beforeAll(async () => {
    loadDatabaseUrl();
    prisma = new PrismaClient();
    aliceToken = await login('alice@example.com', 'password123');
    bobToken = await login('bob@example.com', 'password123');
    const adminEmail = process.env.ADMIN_EMAIL ?? 'admin@example.com';
    const adminPassword = process.env.ADMIN_PASSWORD ?? 'adminpass123';
    adminToken = await login(adminEmail, adminPassword);
    adminTokenValue = await verifyAdmin(adminToken, adminEmail, adminPassword);
    const res = await fetch(`${BASE}/servers`, { headers: { Authorization: `Bearer ${aliceToken}` } });
    const servers: any[] = await res.json();
    let data: any = null;
    for (const server of servers) {
      const net = await fetch(`${BASE}/servers/${server.id}/network`, {
        headers: { Authorization: `Bearer ${aliceToken}` },
      });
      if (net.status !== 200) continue;
      const body: any = await net.json();
      if (body.localPort) {
        serverId = server.id;
        data = body;
        break;
      }
    }
    expect(data).toBeTruthy();
    nodeId = data.node?.id;
    localPort = data.localPort;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('rejects unauthenticated tunnel routes', async () => {
    const calls: Array<[string, string]> = [
      ['GET', `/servers/any/tunnels`],
      ['GET', `/servers/any/network`],
      ['PATCH', `/servers/any/network`],
      ['POST', `/servers/any/tunnels/check`],
      ['POST', `/servers/any/tunnels`],
      ['DELETE', `/tunnels/any`],
      ['GET', `/admin/tunnels`],
      ['POST', `/admin/nodes/any/playit/install`],
    ];
    for (const [method, url] of calls) {
      const res = await fetch(`${BASE}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({}),
      });
      expect([401, 403]).toContain(res.status);
    }
  });

  it('returns 404 for unknown server', async () => {
    for (const [method, url] of [
      ['GET', '/servers/does-not-exist/network'],
      ['GET', '/servers/does-not-exist/tunnels'],
      ['POST', '/servers/does-not-exist/tunnels/check'],
      ['POST', '/servers/does-not-exist/tunnels'],
    ] as Array<[string, string]>) {
      const res = await fetch(`${BASE}${url}`, {
        method,
        headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
        body: method === 'POST' ? JSON.stringify({ localPort: 25565 }) : undefined,
      });
      expect(res.status).toBe(404);
    }
  });

  it('forbids a non-owner from network and tunnel routes', async () => {
    const res = await fetch(`${BASE}/servers/${serverId}/network`, {
      headers: { Authorization: `Bearer ${bobToken}` },
    });
    expect(res.status).toBe(403);
    const create = await fetch(`${BASE}/servers/${serverId}/tunnels`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bobToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ localPort }),
    });
    expect(create.status).toBe(403);
  });

  it('returns the real network shape without fake public address', async () => {
    const res = await fetch(`${BASE}/servers/${serverId}/network`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    expect(res.status).toBe(200);
    const data: any = await res.json();
    expect(data.serverId).toBe(serverId);
    expect(data.node.id).toBeTruthy();
    expect(Array.isArray(data.allocations)).toBe(true);
    expect(data.localPort).toBe(localPort);
    expect(data.allocations.map((a: any) => a.port)).toContain(localPort);
    expect(['direct', 'playit']).toContain(data.connectionMethod);
    expect(Array.isArray(data.diagnostics)).toBe(true);
    expect(['online', 'offline', 'claim_required', 'not_configured', 'connecting', 'configuration_error']).toContain(data.agent.status);
    if (!data.agent.online) {
      expect(data.publicAddress?.verified ?? false).toBe(false);
    }
    const raw = JSON.stringify(data);
    expect(raw).not.toContain('secretEncrypted');
    expect(raw).not.toContain('secretKey');
  });

  it('validates connection method changes', async () => {
    const bad = await fetch(`${BASE}/servers/${serverId}/network`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionMethod: 'carrier-pigeon' }),
    });
    expect(bad.status).toBe(400);
  });

  it('reports offline node on a live check and never marks the agent online', async () => {
    const res = await fetch(`${BASE}/servers/${serverId}/tunnels/check`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ localPort, protocol: 'tcp' }),
    });
    expect([200, 201]).toContain(res.status);
    const data: any = await res.json();
    expect(data.agent.status).not.toBe('online');
    expect(data.diagnostics.map((d: any) => d.code)).toContain('NODE_OFFLINE');
    expect(data.diagnostics.map((d: any) => d.code)).toContain('PUBLIC_ENDPOINT_PENDING');
  });

  it('explains that Bedrock is unsupported', async () => {
    const res = await fetch(`${BASE}/servers/${serverId}/tunnels/check`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ localPort, edition: 'bedrock', protocol: 'nethernet' }),
    });
    expect([200, 201]).toContain(res.status);
    const data: any = await res.json();
    expect(data.live).toBeNull();
    expect(data.diagnostics.map((d: any) => d.code)).toContain('UNSUPPORTED_PROTOCOL');
    expect(data.agent.status).not.toBe('online');
  });

  it('rejects invalid associate requests with clear errors', async () => {
    const post = (body: any) => fetch(`${BASE}/servers/${serverId}/tunnels`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const badPort = await post({ localPort: 1 });
    expect(badPort.status).toBe(400);
    expect((await badPort.json()).message).toMatch(/not assigned/i);

    const bedrock = await post({ localPort, edition: 'bedrock', protocol: 'nethernet', hostname: 'x.joinmc.link', port: 25565 });
    expect(bedrock.status).toBe(400);
    expect((await bedrock.json()).message).toMatch(/Bedrock/i);

    const noHost = await post({ localPort, protocol: 'tcp' });
    expect(noHost.status).toBe(400);
    expect((await noHost.json()).message).toMatch(/hostname/i);

    const noPort = await post({ localPort, protocol: 'tcp', hostname: 'example.joinmc.link' });
    expect(noPort.status).toBe(400);
    expect((await noPort.json()).message).toMatch(/port/i);

    const offline = await post({ localPort, protocol: 'tcp', hostname: 'example.joinmc.link', port: 25565 });
    expect(offline.status).toBe(400);
    expect((await offline.json()).message).toMatch(/offline/i);
  });

  it('requires admin for Playit management and never exposes secrets', async () => {
    const forbidden = await fetch(`${BASE}/admin/tunnels`, {
      headers: { Authorization: `Bearer ${bobToken}` },
    });
    expect(forbidden.status).toBe(403);

    const fixtureSecret = 'enc:v1:e2e-fixture-secret-value';
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    expect(node).toBeTruthy();
    const previous = await prisma.playitAgent.findUnique({ where: { nodeId } });
    await prisma.playitAgent.upsert({
      where: { nodeId },
      update: { secretEncrypted: fixtureSecret, status: 'offline' },
      create: { nodeId, secretEncrypted: fixtureSecret, status: 'offline' },
    });

    try {
      const res = await fetch(`${BASE}/admin/tunnels`, {
        headers: { Authorization: `Bearer ${adminToken}`, 'x-admin-token': adminTokenValue },
      });
      expect(res.status).toBe(200);
      const data: any = await res.json();
      expect(data.summary).toEqual(expect.objectContaining({ nodes: expect.any(Number), tunnels: expect.any(Number) }));
      expect(Array.isArray(data.agents)).toBe(true);
      expect(Array.isArray(data.tunnels)).toBe(true);
      const mine = data.agents.find((a: any) => a.nodeId === nodeId);
      expect(mine).toBeTruthy();
      expect(mine.status).not.toBe('online');
      const raw = JSON.stringify(data);
      expect(raw).not.toContain(fixtureSecret);
      expect(raw).not.toContain('secretEncrypted');
      expect(raw).not.toContain('secretKey');
    } finally {
      if (previous) {
        await prisma.playitAgent.update({ where: { nodeId }, data: { secretEncrypted: previous.secretEncrypted, status: previous.status } });
      } else {
        await prisma.playitAgent.delete({ where: { nodeId } }).catch(() => null);
      }
    }
  });

  it('validates admin Playit agent calls', async () => {
    const forbidden = await fetch(`${BASE}/admin/nodes/${nodeId}/playit/check`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bobToken}` },
    });
    expect(forbidden.status).toBe(403);

    const unknownNode = await fetch(`${BASE}/admin/nodes/does-not-exist/playit/check`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'x-admin-token': adminTokenValue },
    });
    expect(unknownNode.status).toBe(404);

    const badSecret = await fetch(`${BASE}/admin/nodes/${nodeId}/playit/install`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'x-admin-token': adminTokenValue, 'Content-Type': 'application/json' },
      body: JSON.stringify({ secretKey: 'has space' }),
    });
    expect(badSecret.status).toBe(400);

    const check = await fetch(`${BASE}/admin/nodes/${nodeId}/playit/check`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'x-admin-token': adminTokenValue },
    });
    expect(check.status).toBe(201);
    const data: any = await check.json();
    expect(data.agent.status).not.toBe('online');
    expect(JSON.stringify(data)).not.toContain('secretEncrypted');
  });

  it('returns metadata only for Playit integration', async () => {
    const res = await fetch(`${BASE}/integrations/playit`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    if (text.trim()) {
      const data = JSON.parse(text);
      expect(Object.keys(data).sort()).toEqual(['connected', 'createdAt', 'id', 'provider', 'updatedAt']);
    }
  });

  it('removes one association only and never touches other tunnels', async () => {
    const port = localPort;
    const first = await prisma.tunnel.create({
      data: { serverId, provider: 'playit', name: 'e2e-tunnel-a', hostname: 'e2e-a.joinmc.link', port: 25565, localPort: port, protocol: 'tcp', edition: 'java', status: 'pending' },
    });
    const second = await prisma.tunnel.create({
      data: { serverId, provider: 'playit', name: 'e2e-tunnel-b', hostname: 'e2e-b.joinmc.link', port: 25566, localPort: port, protocol: 'tcp', edition: 'java', status: 'pending' },
    });
    try {
      const noConfirm = await fetch(`${BASE}/tunnels/${first.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${aliceToken}` },
      });
      expect(noConfirm.status).toBe(400);
      expect((await noConfirm.json()).message).toMatch(/confirmation/i);

      const forbidden = await fetch(`${BASE}/tunnels/${first.id}?confirm=true`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${bobToken}` },
      });
      expect(forbidden.status).toBe(403);

      const ok = await fetch(`${BASE}/tunnels/${first.id}?confirm=true`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${aliceToken}` },
      });
      expect(ok.status).toBe(200);

      const remaining = await prisma.tunnel.findUnique({ where: { id: second.id } });
      expect(remaining?.status).not.toBe('deleted');
      const removed = await prisma.tunnel.findUnique({ where: { id: first.id } });
      expect(removed?.status).toBe('deleted');
      expect(removed?.verified).toBe(false);

      // Deleting an already removed association returns 400 or is idempotent, not a crash.
      const again = await fetch(`${BASE}/tunnels/${first.id}?confirm=true`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${aliceToken}` },
      });
      expect([200, 400]).toContain(again.status);
    } finally {
      await prisma.tunnel.deleteMany({ where: { id: { in: [first.id, second.id] } } });
    }
  });
});

export {};
