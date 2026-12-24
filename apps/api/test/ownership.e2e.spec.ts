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

describe('Ownership e2e', () => {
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

  it('bob cannot get alice server', async () => {
    if (!serverId) return;
    const res = await fetch(`${BASE}/servers/${serverId}`, { headers: { Authorization: `Bearer ${bobToken}` } });
    expect([403, 404]).toContain(res.status);
  });

  it('bob cannot list alice files', async () => {
    if (!serverId) return;
    const res = await fetch(`${BASE}/servers/${serverId}/files?path=/`, { headers: { Authorization: `Bearer ${bobToken}` } });
    expect([403, 404]).toContain(res.status);
  });
});
export {};
