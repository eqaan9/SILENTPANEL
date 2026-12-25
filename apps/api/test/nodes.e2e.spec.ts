const BASE = process.env.API_URL ?? 'http://localhost:3001/api/v1';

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

describe('Nodes enrollment + heartbeat e2e', () => {
  it('shows online after a simulated heartbeat', async () => {
    const email = process.env.ADMIN_EMAIL ?? 'admin@example.com';
    const password = process.env.ADMIN_PASSWORD ?? 'adminpass123';
    const token = await login(email, password);
    const adminToken = await verifyAdmin(token, email, password);

    const nodeRes = await fetch(`${BASE}/nodes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'x-admin-token': adminToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'hb-e2e-node', connectionMode: 'outbound', cpuCores: 2, memoryMb: 2048, diskMb: 10000, servicePort: 8443 }),
    });
    const node: any = await nodeRes.json();
    expect([200, 201]).toContain(nodeRes.status);

    const tokRes = await fetch(`${BASE}/nodes/${node.id}/enrollment-token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'x-admin-token': adminToken },
    });
    const tok: any = await tokRes.json();
    const enrollRes = await fetch(`${BASE}/enrollment/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tok.token, name: 'hb-e2e-node', publicAddress: '203.0.113.7' }),
    });
    const enrolled: any = await enrollRes.json();
    expect(enrolled.agentSecret).toBeTruthy();

    const hbRes = await fetch(`${BASE}/enrollment/heartbeat/${node.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: enrolled.agentSecret, metrics: { cpuPercent: 5, ramUsedMb: 256, ramTotalMb: 2048, diskUsedGb: 1, diskTotalGb: 10, networkRx: 10, networkTx: 5 } }),
    });
    expect([200, 201]).toContain(hbRes.status);

    const getRes = await fetch(`${BASE}/nodes/${node.id}`, {
      headers: { Authorization: `Bearer ${token}`, 'x-admin-token': adminToken },
    });
    const got: any = await getRes.json();
    expect(got.status).toBe('online');

    // cleanup
    await fetch(`${BASE}/nodes/${node.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}`, 'x-admin-token': adminToken } });
  }, 30000);
});

export {};
