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

describe('Domains e2e', () => {
  let aliceToken: string;
  let bobToken: string;

  beforeAll(async () => {
    aliceToken = await login('alice@example.com', 'password123');
    bobToken = await login('bob@example.com', 'password123');
  });

  it('rejects unauthenticated list', async () => {
    const res = await fetch(`${BASE}/domains`);
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated create', async () => {
    const res = await fetch(`${BASE}/domains`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'x.example' }),
    });
    expect(res.status).toBe(401);
  });

  it('creates and deletes a domain', async () => {
    const create = await fetch(`${BASE}/domains`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'test-domain.example', type: 'game' }),
    });
    expect(create.status).toBe(201);
    const d: any = await create.json();
    const del = await fetch(`${BASE}/domains/${d.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    expect([200, 204]).toContain(del.status);
  });

  it('forbids non-owner delete', async () => {
    const create = await fetch(`${BASE}/domains`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostname: 'owned-domain.example', type: 'game' }),
    });
    const d: any = await create.json();
    const del = await fetch(`${BASE}/domains/${d.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bobToken}` },
    });
    expect([403, 404]).toContain(del.status);
    // cleanup
    await fetch(`${BASE}/domains/${d.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${aliceToken}` } });
  });
});
export {};
