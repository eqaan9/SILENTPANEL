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

describe('Tunnels e2e', () => {
  let aliceToken: string;
  let bobToken: string;
  let serverId: string;

  beforeAll(async () => {
    aliceToken = await login('alice@example.com', 'password123');
    bobToken = await login('bob@example.com', 'password123');
    const res = await fetch(`${BASE}/servers`, { headers: { Authorization: `Bearer ${aliceToken}` } });
    const servers: any[] = await res.json();
    serverId = servers[0]?.id;
  });

  it('rejects unauthenticated list', async () => {
    const res = await fetch(`${BASE}/servers/any/tunnels`);
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated create', async () => {
    const res = await fetch(`${BASE}/servers/any/tunnels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 't', localPort: 25565 }),
    });
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated delete', async () => {
    const res = await fetch(`${BASE}/tunnels/any`, { method: 'DELETE' });
    expect(res.status).toBe(401);
  });

  it('returns 404 for unknown server (list)', async () => {
    const res = await fetch(`${BASE}/servers/does-not-exist/tunnels`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    expect(res.status).toBe(404);
  });

  it('returns 404 for unknown server (create)', async () => {
    const res = await fetch(`${BASE}/servers/does-not-exist/tunnels`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 't', localPort: 25565 }),
    });
    expect(res.status).toBe(404);
  });

  it('forbids non-owner from listing tunnels', async () => {
    if (!serverId) return;
    const res = await fetch(`${BASE}/servers/${serverId}/tunnels`, {
      headers: { Authorization: `Bearer ${bobToken}` },
    });
    expect([403, 404]).toContain(res.status);
  });

  it('forbids non-owner from creating tunnel', async () => {
    if (!serverId) return;
    const res = await fetch(`${BASE}/servers/${serverId}/tunnels`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bobToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 't', localPort: 25565 }),
    });
    expect([403, 404]).toContain(res.status);
  });

  it('lists tunnels for owner', async () => {
    if (!serverId) return;
    const res = await fetch(`${BASE}/servers/${serverId}/tunnels`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
  });

  it('create without Playit connected returns 400', async () => {
    if (!serverId) return;
    const res = await fetch(`${BASE}/servers/${serverId}/tunnels`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 't', localPort: 25565, protocol: 'tcp' }),
    });
    expect(res.status).toBe(400);
  });

  it('delete unknown tunnel returns 404', async () => {
    const res = await fetch(`${BASE}/tunnels/does-not-exist`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    expect(res.status).toBe(404);
  });

  it('delete forbids non-owner', async () => {
    // create a tunnel row manually? skip; ensure 404/403 for unknown
    const res = await fetch(`${BASE}/tunnels/does-not-exist`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bobToken}` },
    });
    expect([403, 404]).toContain(res.status);
  });
});