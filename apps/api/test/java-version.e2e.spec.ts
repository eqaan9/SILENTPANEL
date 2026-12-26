const BASE = process.env.API_URL ?? 'http://localhost:3101/api/v1';

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data: any = await res.json();
  return data.accessToken;
}

describe('javaVersion serialization', () => {
  let adminToken: string;

  beforeAll(async () => {
    adminToken = await login(process.env.ADMIN_EMAIL ?? 'admin@example.com', process.env.ADMIN_PASSWORD ?? 'adminpass123');
  });

  it('rejects a numeric javaVersion', async () => {
    const res = await fetch(`${BASE}/servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Java Regression',
        nodeId: 'does-not-exist',
        software: 'paper',
        version: '1.21.1',
        javaVersion: 21,
        memoryMb: 2048,
        cpuLimit: 1,
        diskMb: 15360,
      }),
    });
    expect(res.status).toBe(400);
    const body: any = await res.json();
    expect(JSON.stringify(body)).toMatch(/javaVersion/i);
  });

  it('accepts a string javaVersion through validation', async () => {
    const res = await fetch(`${BASE}/servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Java Regression',
        nodeId: 'does-not-exist',
        software: 'paper',
        version: '1.21.1',
        javaVersion: '21',
        memoryMb: 2048,
        cpuLimit: 1,
        diskMb: 15360,
      }),
    });
    // Validation passes; failure is only because the node does not exist.
    expect(res.status).toBe(400);
    const body: any = await res.json();
    expect(String(body.message)).toMatch(/node not found/i);
  });

  it('returns compatible Java runtimes for a Minecraft version', async () => {
    const res = await fetch(`${BASE}/minecraft/compatible-java?software=paper&version=1.21.1`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.map((item: any) => item.id)).toEqual(['21', '25']);
  });
});

export {};