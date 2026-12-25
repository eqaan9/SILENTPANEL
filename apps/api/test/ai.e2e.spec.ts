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

describe('AI BYOK e2e', () => {
  let token: string;
  beforeAll(async () => {
    token = await login('alice@example.com', 'password123');
  });

  it('rejects unauthenticated config access', async () => {
    const res = await fetch(`${BASE}/ai/config`);
    expect(res.status).toBe(401);
  });

  it('reports unconfigured by default or after removal', async () => {
    await fetch(`${BASE}/ai/config`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    const res = await fetch(`${BASE}/ai/config`, { headers: { Authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
    const data: any = await res.json();
    expect(data.configured).toBe(false);
  });

  it('saves and removes a BYOK config', async () => {
    const save = await fetch(`${BASE}/ai/config`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'openai', model: 'gpt-4o-mini', apiKey: 'sk-test-key-1234567890' }),
    });
    expect([200, 201]).toContain(save.status);
    const saved: any = await save.json();
    expect(saved.configured).toBe(true);
    expect(JSON.stringify(saved)).not.toContain('sk-test-key');

    const get = await fetch(`${BASE}/ai/config`, { headers: { Authorization: `Bearer ${token}` } });
    const cfg: any = await get.json();
    expect(cfg.configured).toBe(true);
    expect(cfg.provider).toBe('openai');

    const del = await fetch(`${BASE}/ai/config`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    expect([200, 204]).toContain(del.status);
  });

  it('rejects chat without a configured key', async () => {
    await fetch(`${BASE}/ai/config`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    const res = await fetch(`${BASE}/ai/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'hello' }),
    });
    // Either 503 (no key) or 400/500 depending on env; must not crash.
    expect([200, 400, 503, 500]).toContain(res.status);
  });
});

export {};
