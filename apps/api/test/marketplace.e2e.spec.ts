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

describe('Marketplace e2e', () => {
  let token: string;
  beforeAll(async () => {
    token = await login('alice@example.com', 'password123');
  });

  it('rejects unauthenticated search', async () => {
    const res = await fetch(`${BASE}/marketplace/search?provider=modrinth&query=paper`);
    expect(res.status).toBe(401);
  });

  it('searches Modrinth', async () => {
    const res = await fetch(`${BASE}/marketplace/search?provider=modrinth&query=paper&limit=3`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBeGreaterThan(0);
  });

  it('returns 400 for unknown provider', async () => {
    const res = await fetch(`${BASE}/marketplace/search?provider=nope&query=paper`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(400);
  });
});
export {};
