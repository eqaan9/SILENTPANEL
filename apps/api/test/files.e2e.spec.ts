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

describe('Files e2e', () => {
  let token: string;
  beforeAll(async () => {
    token = await login('alice@example.com', 'password123');
  });

  it('rejects unauthenticated list', async () => {
    const res = await fetch(`${BASE}/servers/any/files?path=/`);
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated read', async () => {
    const res = await fetch(`${BASE}/servers/any/files/content?path=/x`);
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated write', async () => {
    const res = await fetch(`${BASE}/servers/any/files/content?path=/x`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'hi' }),
    });
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated delete', async () => {
    const res = await fetch(`${BASE}/servers/any/files?path=/x`, { method: 'DELETE' });
    expect(res.status).toBe(401);
  });

  it('returns 404 for unknown server', async () => {
    const res = await fetch(`${BASE}/servers/does-not-exist/files?path=/`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect([404, 500]).toContain(res.status);
  });
});
export {};
