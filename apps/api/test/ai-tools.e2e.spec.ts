import * as http from 'node:http';

const BASE = process.env.API_URL ?? 'http://localhost:3101/api/v1';

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const data: any = await res.json();
  return data.accessToken;
}

async function verifyAdmin(token: string, email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/verify-admin`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const data: any = await res.json();
  return data.adminToken;
}

describe('AI tool execution gating e2e', () => {
  let mockServer: http.Server;
  let mockPort: number;
  let requestCount = 0;

  beforeAll(async () => {
    mockServer = http.createServer((req, res) => {
      requestCount++;
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        let parsed: any = {};
        try { parsed = JSON.parse(body || '{}'); } catch {}
        const hasToolResult = Array.isArray(parsed.messages) && parsed.messages.some((m: any) => m.role === 'tool');
        const hasTools = Array.isArray(parsed.tools) && parsed.tools.length > 0;
        res.setHeader('Content-Type', 'application/json');
        if (hasToolResult) {
          res.end(JSON.stringify({ choices: [{ message: { content: 'Done after tool.' } }] }));
          return;
        }
        if (hasTools) {
          res.end(JSON.stringify({ choices: [{ message: { content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'send_command', arguments: JSON.stringify({ command: 'say hi' }) } }] } }] }));
        } else {
          res.end(JSON.stringify({ choices: [{ message: { content: 'No tools available.' } }] }));
        }
      });
    });
    await new Promise<void>((resolve) => {
      mockServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = mockServer.address() as any;
    mockPort = addr.port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  });

  it('does not execute tools when safety mode is read-only', async () => {
    const email = process.env.ADMIN_EMAIL ?? 'admin@example.com';
    const password = process.env.ADMIN_PASSWORD ?? 'adminpass123';
    const token = await login(email, password);
    const adminToken = await verifyAdmin(token, email, password);
    const baseUrl = `http://127.0.0.1:${mockPort}`;

    await fetch(`${BASE}/ai/config`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'openai', model: 'gpt-4o-mini', baseUrl, apiKey: 'dummy-key', safetyMode: 'read-only' }),
    });

    requestCount = 0;
    const res = await fetch(`${BASE}/ai/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'x-admin-token': adminToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Send a command to the server', serverId: 'fake-server-id' }),
    });
    // read-only => no tool loop => exactly one provider request
    expect(requestCount).toBe(1);
    // endpoint should still respond (success or provider-level error acceptable)
    expect([200, 201, 400, 503]).toContain(res.status);
  });

  it('does not execute tools for a non-admin user even with tools enabled', async () => {
    const regEmail = `aitool-${Date.now()}@example.com`;
    const regRes = await fetch(`${BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: regEmail, username: `aitool${Date.now()}`, password: 'RegularPass123!' }),
    });
    const regData: any = await regRes.json();
    const userToken = regData.accessToken;

    const baseUrl = `http://127.0.0.1:${mockPort}`;
    await fetch(`${BASE}/ai/config`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'openai', model: 'gpt-4o-mini', baseUrl, apiKey: 'dummy-key', safetyMode: 'tools' }),
    });

    requestCount = 0;
    const res = await fetch(`${BASE}/ai/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Send a command to the server', serverId: 'fake-server-id' }),
    });
    expect(requestCount).toBe(1);
    expect([200, 201, 400, 401, 403, 503]).toContain(res.status);
  });

  it('executes tools when admin is elevated and safety mode is tools', async () => {
    const email = process.env.ADMIN_EMAIL ?? 'admin@example.com';
    const password = process.env.ADMIN_PASSWORD ?? 'adminpass123';
    const token = await login(email, password);
    const adminToken = await verifyAdmin(token, email, password);
    const baseUrl = `http://127.0.0.1:${mockPort}`;

    await fetch(`${BASE}/ai/config`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'openai', model: 'gpt-4o-mini', baseUrl, apiKey: 'dummy-key', safetyMode: 'tools' }),
    });

    requestCount = 0;
    const res = await fetch(`${BASE}/ai/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'x-admin-token': adminToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Send a command to the server', serverId: 'fake-server-id' }),
    });
    // tool loop => at least two provider requests
    expect(requestCount).toBeGreaterThanOrEqual(2);
    expect([200, 201, 400, 503]).toContain(res.status);
  });
});
