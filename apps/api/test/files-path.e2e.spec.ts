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

describe('Files path e2e', () => {
  let token: string;
  let serverId: string;

  beforeAll(async () => {
    token = await login('alice@example.com', 'password123');
    const res = await fetch(`${BASE}/servers`, { headers: { Authorization: `Bearer ${token}` } });
    const servers: any[] = await res.json();
    serverId = servers[0]?.id;
  });

  it('rejects path traversal on list', async () => {
    if (!serverId) return;
    const res = await fetch(`${BASE}/servers/${serverId}/files?path=${encodeURIComponent('../etc')}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect([400, 403, 404]).toContain(res.status);
  });

  it('rejects path traversal on read', async () => {
    if (!serverId) return;
    const res = await fetch(`${BASE}/servers/${serverId}/files/content?path=${encodeURIComponent('/../etc/passwd')}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect([400, 403, 404]).toContain(res.status);
  });
});
export {};
