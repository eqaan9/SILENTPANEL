import { prisma } from '../src/prisma';

const BASE = process.env.API_URL ?? 'http://localhost:3101/api/v1';

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data: any = await res.json();
  return data.accessToken;
}

async function verifyAdmin(token: string, email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/verify-admin`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data: any = await res.json();
  return data.adminToken;
}

describe('Node system e2e: enrollment, live status and reverse command channel', () => {
  const email = process.env.ADMIN_EMAIL ?? 'admin@example.com';
  const password = process.env.ADMIN_PASSWORD ?? 'adminpass123';
  let token: string;
  let adminToken: string;
  let nodeId = '';
  let directNodeId = '';
  let secret = '';
  let directSecret = '';
  const adminHeaders = () => ({ Authorization: `Bearer ${token}`, 'x-admin-token': adminToken, 'Content-Type': 'application/json' });

  beforeAll(async () => {
    token = await login(email, password);
    adminToken = await verifyAdmin(token, email, password);
  });

  afterAll(async () => {
    for (const id of [nodeId, directNodeId]) {
      if (id) {
        await fetch(`${BASE}/nodes/${id}`, { method: 'DELETE', headers: adminHeaders() }).catch(() => undefined);
      }
    }
    await prisma.$disconnect();
  });

  it('rejects an invalid hostname at node creation', async () => {
    const res = await fetch(`${BASE}/nodes`, {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ name: 'bad-host-node', connectionMode: 'outbound', hostname: 'not a hostname!' }),
    });
    expect(res.status).toBe(400);

    const word = await fetch(`${BASE}/nodes`, {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ name: 'bad-host-node-2', connectionMode: 'direct', hostname: 'not a valid host!' }),
    });
    expect(word.status).toBe(400);
  });

  it('shows the node online immediately after enrollment, with no heartbeat yet', async () => {
    const nodeRes = await fetch(`${BASE}/nodes`, {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ name: `hb-e2e-node-${Date.now()}`, connectionMode: 'outbound', cpuCores: 2, memoryMb: 2048, diskMb: 10000, servicePort: 8443 }),
    });
    const node: any = await nodeRes.json();
    expect([200, 201]).toContain(nodeRes.status);
    expect(node.status).toBe('pending');
    nodeId = node.id;

    const tokRes = await fetch(`${BASE}/nodes/${nodeId}/enrollment-token`, { method: 'POST', headers: adminHeaders() });
    const tok: any = await tokRes.json();
    expect(tok.token).toBeTruthy();

    // The installer previews the token to auto-detect node details.
    const previewRes = await fetch(`${BASE}/enrollment/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tok.token }),
    });
    const preview: any = await previewRes.json();
    expect(previewRes.status).toBe(201);
    expect(preview).toMatchObject({ name: node.name, connectionMode: 'outbound', bound: true });

    const enrollRes = await fetch(`${BASE}/enrollment/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tok.token, name: node.name, hostname: 'node-fra-01.example.com', agentVersion: '0.3.0' }),
    });
    const enrolled: any = await enrollRes.json();
    expect(enrollRes.status).toBe(201);
    expect(enrolled.agentSecret).toBeTruthy();
    secret = enrolled.agentSecret;

    const getRes = await fetch(`${BASE}/nodes/${nodeId}`, { headers: adminHeaders() });
    const got: any = await getRes.json();
    expect(got.status).toBe('online');
    expect(got.hostname).toBe('node-fra-01.example.com');
    expect(got.hasSecret).toBe(true);

    const statusRes = await fetch(`${BASE}/enrollment/nodes/${nodeId}/status`);
    const statusJson: any = await statusRes.json();
    expect(statusRes.status).toBe(200);
    expect(statusJson.status).toBe('online');

    const summaryRes = await fetch(`${BASE}/enrollment/summary`);
    const summary: any = await summaryRes.json();
    expect(summary.online).toBeGreaterThanOrEqual(1);

    // Older agents only send legacy heartbeats; this must keep working.
    const hbRes = await fetch(`${BASE}/enrollment/heartbeat/${nodeId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, agentVersion: '0.3.0' }),
    });
    expect([200, 201]).toContain(hbRes.status);
  });

  it('auto-detects a direct node with location and address from the token and enrolls it online', async () => {
    // A node can start as outbound and be switched to direct with a hostname/IP later.
    const nodeRes = await fetch(`${BASE}/nodes`, {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ name: `direct-e2e-node-${Date.now()}`, connectionMode: 'outbound' }),
    });
    const node: any = await nodeRes.json();
    expect([200, 201]).toContain(nodeRes.status);
    directNodeId = node.id;

    const patchRes = await fetch(`${BASE}/nodes/${directNodeId}`, {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ connectionMode: 'direct', hostname: '203.0.113.10', location: 'eu-fra-1' }),
    });
    const patched: any = await patchRes.json();
    expect(patchRes.status).toBe(200);
    expect(patched.connectionMode).toBe('direct');
    expect(patched.location).toBe('eu-fra-1');
    expect(patched.publicAddress).toBe('203.0.113.10');

    const tokRes = await fetch(`${BASE}/nodes/${directNodeId}/enrollment-token`, { method: 'POST', headers: adminHeaders() });
    const tok: any = await tokRes.json();
    expect(tok.token).toBeTruthy();
    expect(tok.command).toContain(`PUBLIC_ADDRESS='203.0.113.10'`);
    expect(tok.command).toContain(`NODE_LOCATION='eu-fra-1'`);
    expect(tok.command).toContain(`CONNECTION_MODE='direct'`);

    const previewRes = await fetch(`${BASE}/enrollment/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tok.token }),
    });
    const preview: any = await previewRes.json();
    expect(previewRes.status).toBe(201);
    expect(preview).toMatchObject({
      bound: true,
      nodeId: directNodeId,
      name: patched.name,
      connectionMode: 'direct',
      location: 'eu-fra-1',
      publicAddress: '203.0.113.10',
    });

    // The agent does not have to send the address again; the panel keeps its values.
    const enrollRes = await fetch(`${BASE}/enrollment/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tok.token, name: patched.name, agentVersion: '0.3.1' }),
    });
    const enrolled: any = await enrollRes.json();
    expect(enrollRes.status).toBe(201);
    expect(enrolled.agentSecret).toBeTruthy();
    directSecret = enrolled.agentSecret;

    const gotRes = await fetch(`${BASE}/nodes/${directNodeId}`, { headers: adminHeaders() });
    const got: any = await gotRes.json();
    expect(got.status).toBe('online');
    expect(got.connectionMode).toBe('direct');
    expect(got.publicAddress).toBe('203.0.113.10');
    expect(got.location).toBe('eu-fra-1');
  });

  it('uses the outbound channel when a direct node address is unreachable', async () => {
    const admin = await prisma.user.findUnique({ where: { email } });
    expect(admin?.id).toBeTruthy();

    const allocRes = await fetch(`${BASE}/allocations`, {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ nodeId: directNodeId, ip: '203.0.113.10', port: 25594 }),
    });
    const alloc: any = await allocRes.json();
    expect([200, 201]).toContain(allocRes.status);

    let polling = true;
    const poller = (async () => {
      while (polling) {
        const pr = await fetch(`${BASE}/enrollment/poll/${directNodeId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret: directSecret, agentVersion: '0.3.1' }),
        }).catch(() => null);
        if (!pr || !pr.ok) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        const data: any = await pr.json().catch(() => ({ commands: [] }));
        for (const cmd of data.commands ?? []) {
          let status = 404;
          let body = '{}';
          if (cmd.method === 'POST' && cmd.path === '/servers') {
            const payload = JSON.parse(cmd.body || '{}');
            status = 201;
            body = JSON.stringify({ containerId: `e2e-${payload.serverId}` });
          } else if (cmd.method === 'DELETE') {
            status = 200;
          }
          await fetch(`${BASE}/enrollment/results/${directNodeId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ secret: directSecret, results: [{ id: cmd.id, status, body, encoding: 'utf8' }] }),
          }).catch(() => undefined);
        }
      }
    })();

    let serverId = '';
    try {
      const res = await fetch(`${BASE}/servers`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Direct fallback test',
          ownerId: admin!.id,
          nodeId: directNodeId,
          software: 'paper',
          version: '1.21.1',
          javaVersion: '21',
          memoryMb: 512,
          cpuLimit: 1,
          diskMb: 1024,
          allocationId: alloc.id,
        }),
      });
      const created: any = await res.json();
      expect(res.status).toBe(201);
      expect(created.containerId).toBe(`e2e-${created.id}`);
      serverId = created.id;

      const nodeRes = await fetch(`${BASE}/nodes/${directNodeId}`, { headers: adminHeaders() });
      const node: any = await nodeRes.json();
      expect(node.agentAddressSuspect).toBe(true);
    } finally {
      if (serverId) {
        await fetch(`${BASE}/servers/${serverId}`, { method: 'DELETE', headers: adminHeaders() }).catch(() => undefined);
      }
      polling = false;
      await poller.catch(() => undefined);
    }
  }, 90000);

  it('lets the agent poll for a queued command and post its result', async () => {
    // Queue a command directly. This is what AgentClientService does for outbound nodes.
    const command = await prisma.nodeCommand.create({
      data: { nodeId, method: 'GET', path: '/health', body: '' },
    });

    const pollRes = await fetch(`${BASE}/enrollment/poll/${nodeId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret,
        agentVersion: '0.3.0',
        metrics: { cpuPercent: 5, ramUsedMb: 256, ramTotalMb: 2048, diskUsedGb: 1, diskTotalGb: 10, networkRx: 10, networkTx: 5 },
      }),
    });
    const poll: any = await pollRes.json();
    expect(pollRes.status).toBe(201);
    expect(poll.commands.map((c: any) => c.id)).toContain(command.id);
    expect(poll.commands[0].path).toBe('/health');

    const resent = await prisma.nodeCommand.findUnique({ where: { id: command.id } });
    expect(resent?.status).toBe('running');

    const resultRes = await fetch(`${BASE}/enrollment/results/${nodeId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret,
        results: [{ id: command.id, status: 200, body: '{"status":"ok"}', encoding: 'utf8' }],
      }),
    });
    expect([200, 201]).toContain(resultRes.status);

    const done = await prisma.nodeCommand.findUnique({ where: { id: command.id } });
    expect(done?.status).toBe('done');
    expect(done?.httpStatus).toBe(200);
    expect(done?.response).toBe('{"status":"ok"}');

    // A wrong secret must be rejected.
    const bad = await fetch(`${BASE}/enrollment/poll/${nodeId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: 'wrong-secret', metrics: {} }),
    });
    expect(bad.status).toBe(401);
  });

  it('keeps maintenance separate from online status', async () => {
    const on = await fetch(`${BASE}/nodes/${nodeId}/maintenance`, { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ value: true }) });
    const onJson: any = await on.json();
    expect([200, 201]).toContain(on.status);
    expect(onJson.status).toBe('maintenance');

    const off = await fetch(`${BASE}/nodes/${nodeId}/maintenance`, { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ value: false }) });
    const offJson: any = await off.json();
    expect([200, 201]).toContain(off.status);
    expect(offJson.status).toBe('online');
  });
});
