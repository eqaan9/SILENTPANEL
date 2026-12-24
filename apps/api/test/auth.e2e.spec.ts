const BASE = process.env.API_URL ?? 'http://localhost:3001/api/v1';

describe('Auth e2e', () => {
  it('rejects invalid login', async () => {
    const res = await fetch(`${BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nope@example.com', password: 'wrong' }),
    });
    expect([400, 401, 404]).toContain(res.status);
  });

  it('rejects unauthenticated me', async () => {
    const res = await fetch(`${BASE}/auth/me`);
    expect(res.status).toBe(401);
  });

  it('logs in valid user', async () => {
    const res = await fetch(`${BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@example.com', password: 'password123' }),
    });
    expect([200, 201]).toContain(res.status);
    const data: any = await res.json();
    expect(data.accessToken).toBeTruthy();
  });
});
export {};
