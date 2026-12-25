const BASE = process.env.API_URL ?? 'http://localhost:3101/api/v1';

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data: any = await res.json();
  if (!res.ok) throw new Error(`login failed: ${res.status} ${JSON.stringify(data)}`);
  return data.accessToken;
}

async function verifyAdmin(token: string, email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/verify-admin`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data: any = await res.json();
  if (!res.ok) throw new Error(`verify-admin failed: ${res.status} ${JSON.stringify(data)}`);
  return data.adminToken;
}

describe('allocations flow', () => {
  const adminEmail = process.env.ADMIN_EMAIL ?? 'admin@example.com';
  const adminPassword = process.env.ADMIN_PASSWORD ?? 'adminpass123';
  let adminToken: string;
  let adminHeader: string;
  let nodeId: string;
  let allocationId: string;
  let regularToken: string;
  let regularUserId: string;
  const regularEmail = `alloc-test-${Date.now()}@example.com`;
  const regularPassword = 'RegularPass123!';

  beforeAll(async () => {
    adminToken = await login(adminEmail, adminPassword);
    const adminTokenValue = await verifyAdmin(adminToken, adminEmail, adminPassword);
    adminHeader = `Bearer ${adminToken}`;

    // Self-seed an online enrolled node so the suite does not depend on pre-existing data.
    const createNodeRes = await fetch(`${BASE}/nodes`, {
      method: 'POST',
      headers: { Authorization: adminHeader, 'x-admin-token': adminTokenValue, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `alloc-node-${Date.now()}`, connectionMode: 'outbound', cpuCores: 2, memoryMb: 2048, diskMb: 10000, servicePort: 8443 }),
    });
    const createdNode: any = await createNodeRes.json();
    if (!createNodeRes.ok) throw new Error(`node create failed: ${createNodeRes.status} ${JSON.stringify(createdNode)}`);
    nodeId = createdNode.id;

    const tokRes = await fetch(`${BASE}/nodes/${nodeId}/enrollment-token`, {
      method: 'POST',
      headers: { Authorization: adminHeader, 'x-admin-token': adminTokenValue },
    });
    const tok: any = await tokRes.json();
    if (!tokRes.ok) throw new Error(`enrollment token failed: ${tokRes.status} ${JSON.stringify(tok)}`);

    const enrollRes = await fetch(`${BASE}/enrollment/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tok.token, name: createdNode.name, publicAddress: '203.0.113.9' }),
    });
    const enrolled: any = await enrollRes.json();
    if (!enrollRes.ok) throw new Error(`enrollment failed: ${enrollRes.status} ${JSON.stringify(enrolled)}`);

    const hbRes = await fetch(`${BASE}/enrollment/heartbeat/${nodeId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: enrolled.agentSecret, metrics: { cpuPercent: 5, ramUsedMb: 256, ramTotalMb: 2048, diskUsedGb: 1, diskTotalGb: 10, networkRx: 10, networkTx: 5 } }),
    });
    if (!hbRes.ok) throw new Error(`heartbeat failed: ${hbRes.status}`);

    const regRes = await fetch(`${BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: regularEmail, username: `alloctest${Date.now()}`, password: regularPassword }),
    });
    const regData: any = await regRes.json();
    regularToken = regData.accessToken;
    regularUserId = regData.user.id;

    const createRes = await fetch(`${BASE}/allocations`, {
      method: 'POST',
      headers: { Authorization: adminHeader, 'x-admin-token': adminTokenValue, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId, ip: '127.0.0.1', port: 25599 }),
    });
    const created: any = await createRes.json();
    if (!createRes.ok) throw new Error(`allocation create failed: ${createRes.status} ${JSON.stringify(created)}`);
    allocationId = created.id;
  });

  afterAll(async () => {
    const adminTokenValue = await verifyAdmin(adminToken, adminEmail, adminPassword).catch(() => '');
    if (allocationId) {
      await fetch(`${BASE}/allocations/${allocationId}`, {
        method: 'DELETE',
        headers: { Authorization: adminHeader, 'x-admin-token': adminTokenValue },
      }).catch(() => undefined);
    }
    if (nodeId) {
      await fetch(`${BASE}/nodes/${nodeId}`, {
        method: 'DELETE',
        headers: { Authorization: adminHeader, 'x-admin-token': adminTokenValue },
      }).catch(() => undefined);
    }
  });

  it('exposes the available allocation to a regular user', async () => {
    const res = await fetch(`${BASE}/nodes/${nodeId}/allocations`, {
      headers: { Authorization: `Bearer ${regularToken}` },
    });
    expect(res.status).toBe(200);
    const allocations: any[] = await res.json();
    expect(allocations.some((a) => a.id === allocationId && a.assigned === false)).toBe(true);
  });

  it('keeps the allocation available when server creation fails', async () => {
    const res = await fetch(`${BASE}/servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${regularToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Allocation Flow Test',
        ownerId: regularUserId,
        nodeId,
        software: 'paper',
        version: '1.21.1',
        javaVersion: '21',
        memoryMb: 1024,
        cpuLimit: 1,
        diskMb: 10240,
        allocationId,
      }),
    });

    const before = await fetch(`${BASE}/nodes/${nodeId}/allocations`, {
      headers: { Authorization: `Bearer ${regularToken}` },
    });
    const allocations: any[] = await before.json();
    const allocation = allocations.find((a) => a.id === allocationId);
    expect(allocation).toBeDefined();
    expect(allocation.assigned).toBe(false);

    // The test node agent is expected to reject container creation; either way the
    // allocation must not remain occupied after a failed request.
    if (res.status === 201) {
      const server: any = await res.json();
      const adminTokenValue = await verifyAdmin(adminToken, adminEmail, adminPassword);
      await fetch(`${BASE}/servers/${server.id}`, {
        method: 'DELETE',
        headers: { Authorization: adminHeader, 'x-admin-token': adminTokenValue },
      }).catch(() => undefined);
    } else {
      expect(res.status).toBe(400);
    }
  });
});

export {};