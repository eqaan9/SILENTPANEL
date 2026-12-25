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

describe('Cloudflare DNS e2e', () => {
  let token: string;
  beforeAll(async () => {
    token = await login('alice@example.com', 'password123');
  });

  it('rejects unauthenticated sync', async () => {
    const res = await fetch(`${BASE}/integrations/cloudflare/dns/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'x.example.com', content: '1.2.3.4' }),
    });
    expect(res.status).toBe(401);
  });

  it('rejects sync when Cloudflare is not connected', async () => {
    // Ensure no stored integration.
    await fetch(`${BASE}/integrations/cloudflare`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    const res = await fetch(`${BASE}/integrations/cloudflare/dns/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'x.example.com', content: '1.2.3.4' }),
    });
    expect(res.status).toBe(400);
  });

  it('validates required fields', async () => {
    const res = await fetch(`${BASE}/integrations/cloudflare/dns/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });
});

export {};
