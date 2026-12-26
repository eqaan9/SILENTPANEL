import * as http from 'node:http';

const BASE = process.env.API_URL ?? 'http://localhost:3101/api/v1';

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data: any = await res.json();
  if (!res.ok) throw new Error(`login failed: ${res.status} ${JSON.stringify(data)}`);
  return data.accessToken;
}

async function verifyAdmin(token: string, email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/verify-admin`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data: any = await res.json();
  if (!res.ok) throw new Error(`verify-admin failed: ${res.status} ${JSON.stringify(data)}`);
  return data.adminToken;
}

async function waitForOperation(serverId: string, opId: string, token: string, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let last: any = null;
  while (Date.now() < deadline) {
    const res = await fetch(`${BASE}/servers/${serverId}/operations/${opId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    last = await res.json();
    if (last?.status && last.status !== 'running') return last;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Operation ${opId} did not finish in time: ${JSON.stringify(last)}`);
}

function parseSseEvents(raw: string): any[] {
  const events: any[] = [];
  for (const block of raw.split('\n\n')) {
    const dataLines = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());
    if (dataLines.length === 0) continue;
    const payload = dataLines.join('\n');
    if (!payload || payload === '[DONE]') continue;
    try {
      events.push(JSON.parse(payload));
    } catch {
      // ignore keep-alive chunks
    }
  }
  return events;
}

describe('Server owner dashboard e2e (regular owner, not admin)', () => {
  const adminEmail = process.env.ADMIN_EMAIL ?? 'admin@example.com';
  const adminPassword = process.env.ADMIN_PASSWORD ?? 'adminpass123';
  const SECRET_AI_KEY = 'sk-owner-secret-key-1234567890abcdef';

  let aliceToken = '';
  let bobToken = '';
  let adminToken = '';
  let adminElevated = '';
  let adminHeaders = (): Record<string, string> => ({
    Authorization: `Bearer ${adminToken}`,
    'x-admin-token': adminElevated,
    'Content-Type': 'application/json',
  });
  let aliceHeaders = (): Record<string, string> => ({
    Authorization: `Bearer ${aliceToken}`,
    'Content-Type': 'application/json',
  });

  let nodeId = '';
  let agentSecret = '';
  let allocationId = '';
  let serverId = '';
  let localPort = 25565;
  let pollerRunning = false;
  let poller: Promise<void> | null = null;
  let mockServer: http.Server;
  let mockPort = 0;
  let mockRequests: any[] = [];

  const agentCommands: Array<{ method: string; path: string; body: any }> = [];

  async function cleanup() {
    pollerRunning = false;
    await poller?.catch(() => undefined);
    poller = null;
    if (serverId) {
      await fetch(`${BASE}/servers/${serverId}`, { method: 'DELETE', headers: aliceHeaders() }).catch(() => undefined);
      await fetch(`${BASE}/servers/${serverId}`, { method: 'DELETE', headers: adminHeaders() }).catch(() => undefined);
      serverId = '';
    }
    if (allocationId) {
      await fetch(`${BASE}/allocations/${allocationId}`, { method: 'DELETE', headers: adminHeaders() }).catch(() => undefined);
      allocationId = '';
    }
    if (nodeId) {
      await fetch(`${BASE}/nodes/${nodeId}`, { method: 'DELETE', headers: adminHeaders() }).catch(() => undefined);
      nodeId = '';
    }
  }

  beforeAll(async () => {
    aliceToken = await login('alice@example.com', 'password123');
    bobToken = await login('bob@example.com', 'password123');
    adminToken = await login(adminEmail, adminPassword);
    adminElevated = await verifyAdmin(adminToken, adminEmail, adminPassword);

    // Local mock AI provider used for Test Connection and real chat streaming.
    mockServer = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        let parsed: any = {};
        try { parsed = JSON.parse(raw || '{}'); } catch { parsed = {}; }
        mockRequests.push({ method: req.method, url: req.url, body: parsed });
        if (String(req.url ?? '').includes('/models')) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ data: [{ id: 'mock-model' }] }));
          return;
        }
        const messages: any[] = Array.isArray(parsed.messages) ? parsed.messages : [];
        const hasToolResult = messages.some((m) => m.role === 'tool');
        const hasTools = Array.isArray(parsed.tools) && parsed.tools.length > 0;
        res.setHeader('Content-Type', 'application/json');
        if (hasTools && !hasToolResult && parsed.stream === false) {
          res.end(JSON.stringify({
            choices: [{
              message: {
                content: '',
                tool_calls: [{
                  id: 'call_motd_1',
                  type: 'function',
                  function: { name: 'set_server_motd', arguments: JSON.stringify({ motd: 'Approved MOTD from AI' }) },
                }],
              },
            }],
          }));
          return;
        }
        res.end(JSON.stringify({ choices: [{ message: { content: 'I proposed the MOTD change. Please approve it.' } }] }));
      });
    });
    await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', () => resolve()));
    mockPort = (mockServer.address() as any).port;

    // Create and enroll a test outbound node, then run a fake agent poller that
    // acknowledges the panel's real commands and returns real operation progress.
    const nodeRes = await fetch(`${BASE}/nodes`, {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({
        name: `owner-e2e-node-${Date.now()}`,
        connectionMode: 'outbound',
        cpuCores: 4,
        memoryMb: 8192,
        diskMb: 100000,
        servicePort: 8443,
      }),
    });
    const node: any = await nodeRes.json();
    if (!nodeRes.ok) throw new Error(`node create failed: ${nodeRes.status} ${JSON.stringify(node)}`);
    nodeId = node.id;

    const tokRes = await fetch(`${BASE}/nodes/${nodeId}/enrollment-token`, {
      method: 'POST',
      headers: adminHeaders(),
    });
    const tok: any = await tokRes.json();
    if (!tokRes.ok) throw new Error(`enrollment token failed: ${tokRes.status} ${JSON.stringify(tok)}`);

    const enrollRes = await fetch(`${BASE}/enrollment/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tok.token, name: node.name, hostname: 'owner-e2e.example', agentVersion: '0.4.0' }),
    });
    const enrolled: any = await enrollRes.json();
    if (!enrollRes.ok) throw new Error(`enrollment failed: ${enrollRes.status} ${JSON.stringify(enrolled)}`);
    agentSecret = enrolled.agentSecret;

    pollerRunning = true;
    poller = (async () => {
      while (pollerRunning) {
        const pr = await fetch(`${BASE}/enrollment/poll/${nodeId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret: agentSecret, agentVersion: '0.4.0' }),
        }).catch(() => null);
        if (!pr || !pr.ok) {
          await new Promise((r) => setTimeout(r, 150));
          continue;
        }
        const data: any = await pr.json().catch(() => ({ commands: [] }));
        for (const cmd of data.commands ?? []) {
          let status = 200;
          let body: any = {};
          let parsedBody: any = null;
          try { parsedBody = cmd.body ? JSON.parse(cmd.body) : null; } catch { parsedBody = cmd.body; }
          agentCommands.push({ method: cmd.method, path: cmd.path, body: parsedBody });
          if (cmd.method === 'POST' && cmd.path === '/servers') {
            status = 201;
            body = { containerId: `owner-e2e-${parsedBody?.serverId ?? 'new'}` };
          } else if (cmd.method === 'POST' && cmd.path === '/images/pull') {
            body = { ok: true, image: parsedBody?.image };
          } else if (cmd.method === 'POST' && /\/volume\/clean$/.test(cmd.path)) {
            body = { ok: true, cleaned: true };
          } else if (cmd.method === 'GET' && /\/state$/.test(cmd.path)) {
            body = { state: 'offline', running: false };
          } else if (cmd.method === 'POST' && /\/backups$/.test(cmd.path)) {
            body = { ok: true, size: 1024, location: 'local' };
          } else {
            body = { ok: true };
          }
          await fetch(`${BASE}/enrollment/results/${nodeId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ secret: agentSecret, results: [{ id: cmd.id, status, body: JSON.stringify(body), encoding: 'utf8' }] }),
          }).catch(() => undefined);
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    })();

    localPort = 26000 + Math.floor(Math.random() * 2000);
    const allocRes = await fetch(`${BASE}/allocations`, {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ nodeId, ip: '127.0.0.1', port: localPort }),
    });
    const alloc: any = await allocRes.json();
    if (!allocRes.ok) throw new Error(`allocation create failed: ${allocRes.status} ${JSON.stringify(alloc)}`);
    allocationId = alloc.id;

    // A regular owner (alice, not an administrator) creates the server with her own token.
    const createRes = await fetch(`${BASE}/servers`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({
        name: `Owner Settings E2E ${Date.now()}`,
        nodeId,
        software: 'paper',
        version: '1.21.1',
        javaVersion: '21',
        memoryMb: 1024,
        cpuLimit: 1,
        diskMb: 2048,
        allocationId,
      }),
    });
    const created: any = await createRes.json();
    if (!createRes.ok) throw new Error(`server create failed: ${createRes.status} ${JSON.stringify(created)}`);
    serverId = created.id;
    expect(created.ownerId).toBeTruthy();
  }, 60000);

  afterAll(async () => {
    await cleanup();
    if (mockServer) await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }, 60000);

  it('lets the regular owner open every server settings section', async () => {
    for (const path of ['', '/software', '/java', '/network', '/custom-domain', '/ai/config', '/ai/conversations', '/ai/actions']) {
      const res = await fetch(`${BASE}/servers/${serverId}${path}`, { headers: aliceHeaders() });
      expect([200]).toContain(res.status);
    }
    const softwareRes = await fetch(`${BASE}/servers/${serverId}/software`, { headers: aliceHeaders() });
    const software: any = await softwareRes.json();
    expect(software.current).toMatchObject({ software: 'paper', version: '1.21.1', javaVersion: '21' });
    expect(software.software.map((s: any) => s.id)).toEqual(expect.arrayContaining(['vanilla', 'paper', 'purpur', 'fabric', 'forge', 'neoforge']));
    expect(Array.isArray(software.installed.plugins)).toBe(true);
    expect(Array.isArray(software.installed.mods)).toBe(true);

    const javaRes = await fetch(`${BASE}/servers/${serverId}/java`, { headers: aliceHeaders() });
    const java: any = await javaRes.json();
    expect(java.current).toMatchObject({ javaVersion: '21', image: 'itzg/minecraft-server:java21', compatible: true });
    expect(java.runtimes.map((r: any) => r.id)).toEqual(expect.arrayContaining(['21', '25']));
    const byId = Object.fromEntries(java.runtimes.map((r: any) => [r.id, r]));
    expect(byId['21'].compatible).toBe(true);
    expect(byId['25'].compatible).toBe(true);
    expect(byId['8'].compatible).toBe(false);
    expect(byId['25'].image).toBe('itzg/minecraft-server:java25');
  });

  it('blocks another user from all owner server settings, credentials and actions', async () => {
    const bob = (): Record<string, string> => ({ Authorization: `Bearer ${bobToken}`, 'Content-Type': 'application/json' });
    const gets = ['', '/software', '/java', '/network', '/custom-domain', '/ai/config', '/ai/conversations', '/ai/actions'];
    for (const path of gets) {
      const res = await fetch(`${BASE}/servers/${serverId}${path}`, { headers: bob() });
      expect(res.status).toBe(403);
    }
    const calls: Array<[string, string, any?]> = [
      ['POST', `/servers/${serverId}/software/preview`, { software: 'paper', version: '1.21.1' }],
      ['POST', `/servers/${serverId}/software`, { software: 'paper', version: '1.21.1', confirm: true, backup: false }],
      ['POST', `/servers/${serverId}/java`, { javaVersion: '25', confirm: true }],
      ['POST', `/servers/${serverId}/reinstall`, { mode: 'world', confirm: true, backup: false }],
      ['PATCH', `/servers/${serverId}/network`, { connectionMethod: 'direct' }],
      ['POST', `/servers/${serverId}/tunnels/check`, { localPort, protocol: 'tcp' }],
      ['POST', `/servers/${serverId}/custom-domain/token`, { apiToken: 'bob-token' }],
      ['POST', `/servers/${serverId}/custom-domain/verify-zone`, { hostname: 'play.example.com' }],
      ['POST', `/servers/${serverId}/custom-domain/verify-dns`, {}],
      ['DELETE', `/servers/${serverId}/custom-domain`],
      ['POST', `/servers/${serverId}/ai/config`, { provider: 'openai', model: 'gpt-4o-mini', apiKey: 'bob-key' }],
      ['POST', `/servers/${serverId}/ai/config/test`, {}],
      ['POST', `/servers/${serverId}/ai/chat/stream`, { message: 'hello' }],
    ];
    for (const [method, url, body] of calls) {
      const res = await fetch(`${BASE}${url}`, { method, headers: bob(), body: body === undefined ? undefined : JSON.stringify(body) });
      expect([403, 404]).toContain(res.status);
    }
    // Another user also cannot approve or reject an owner's AI action.
    const createConv = await fetch(`${BASE}/servers/${serverId}/ai/conversations`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ title: 'Permission test' }),
    });
    expect([200, 201]).toContain(createConv.status);
  });

  it('previews and really changes Minecraft software/version with compatibility warnings, confirmation and operation logs', async () => {
    const versionsRes = await fetch(`${BASE}/minecraft/versions?software=paper`, { headers: aliceHeaders() });
    const versions: string[] = await versionsRes.json();
    const targetVersion = versions.find((v) => v === '1.21.1') && versions.includes('1.20.6')
      ? '1.20.6'
      : (versions.find((v) => v !== '1.21.1') ?? '1.21.1');
    expect(targetVersion).not.toBe('1.21.1');

    const previewRes = await fetch(`${BASE}/servers/${serverId}/software/preview`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ software: 'purpur', version: targetVersion }),
    });
    const preview: any = await previewRes.json();
    expect(previewRes.status).toBe(201);
    expect(preview.to).toMatchObject({ software: 'purpur', version: targetVersion });
    expect(Array.isArray(preview.warnings)).toBe(true);
    expect(preview.warnings.join(' ')).toMatch(/downgrade|older|software changes/i);
    expect(preview.requiresConfirmation).toBe(true);
    expect(Array.isArray(preview.preserves)).toBe(true);
    expect(Array.isArray(preview.replaces)).toBe(true);

    const noConfirm = await fetch(`${BASE}/servers/${serverId}/software`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ software: 'purpur', version: targetVersion, backup: false }),
    });
    expect(noConfirm.status).toBe(400);
    expect(JSON.stringify(await noConfirm.json())).toMatch(/confirmation/i);

    const changeRes = await fetch(`${BASE}/servers/${serverId}/software`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ software: 'purpur', version: targetVersion, confirm: true, backup: false }),
    });
    const changed: any = await changeRes.json();
    expect([200, 201]).toContain(changeRes.status);
    expect(changed.operationId).toBeTruthy();
    const op = await waitForOperation(serverId, changed.operationId, aliceToken);
    expect(op.status).toBe('succeeded');
    expect(op.logs?.length).toBeGreaterThan(2);
    expect(op.result).toMatchObject({ software: 'purpur', version: targetVersion });

    const serverRes = await fetch(`${BASE}/servers/${serverId}`, { headers: aliceHeaders() });
    const server: any = await serverRes.json();
    expect(server.software).toBe('purpur');
    expect(server.version).toBe(targetVersion);
    expect(server.containerId).toContain('owner-e2e-');

    // The node actually received software clean, image pull and container recreate commands.
    expect(agentCommands.some((c) => c.method === 'POST' && c.path === `/servers/${serverId}/volume/clean`)).toBe(true);
    expect(agentCommands.some((c) => c.method === 'POST' && c.path === '/images/pull')).toBe(true);
    expect(agentCommands.some((c) => c.method === 'POST' && c.path === '/servers')).toBe(true);
  }, 60000);

  it('selects a compatible Java runtime, rejects an incompatible one and resolves/pulls itzg images', async () => {
    const bad = await fetch(`${BASE}/servers/${serverId}/java`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ javaVersion: '8', confirm: true }),
    });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(await bad.json())).toMatch(/not compatible/i);

    const res = await fetch(`${BASE}/servers/${serverId}/java`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ javaVersion: '25', confirm: true }),
    });
    const body: any = await res.json();
    expect([200, 201]).toContain(res.status);
    const op = await waitForOperation(serverId, body.operationId, aliceToken);
    expect(op.status).toBe('succeeded');
    expect(op.result).toMatchObject({ javaVersion: '25', image: 'itzg/minecraft-server:java25' });
    expect(op.result.preserved).toEqual(expect.arrayContaining(['World files', 'Configuration', 'Backups']));

    const serverRes = await fetch(`${BASE}/servers/${serverId}`, { headers: aliceHeaders() });
    const server: any = await serverRes.json();
    expect(server.javaVersion).toBe('25');
    expect(agentCommands.some((c) => c.method === 'POST' && c.path === '/images/pull' && c.body?.image === 'itzg/minecraft-server:java25')).toBe(true);

    const infoRes = await fetch(`${BASE}/servers/${serverId}/java`, { headers: aliceHeaders() });
    const info: any = await infoRes.json();
    expect(info.current.javaVersion).toBe('25');
    expect(info.current.compatible).toBe(true);
  }, 60000);

  it('requires confirmation and runs real reinstall/reset modes with progress', async () => {
    const noConfirm = await fetch(`${BASE}/servers/${serverId}/reinstall`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ mode: 'world', backup: false }),
    });
    expect(noConfirm.status).toBe(400);

    for (const mode of ['config', 'world', 'software', 'full']) {
      const res = await fetch(`${BASE}/servers/${serverId}/reinstall`, {
        method: 'POST',
        headers: aliceHeaders(),
        body: JSON.stringify({ mode, confirm: true, backup: false }),
      });
      const body: any = await res.json();
      expect([200, 201]).toContain(res.status);
      expect(body.operationId).toBeTruthy();
      const op = await waitForOperation(serverId, body.operationId, aliceToken);
      expect(op.status).toBe('succeeded');
      expect(op.result.mode).toBe(mode);
      expect(agentCommands.some((c) => c.method === 'POST' && c.path === `/servers/${serverId}/volume/clean`)).toBe(true);
    }
    const serverRes = await fetch(`${BASE}/servers/${serverId}`, { headers: aliceHeaders() });
    expect(serverRes.status).toBe(200);
  }, 90000);

  it('shows real connectivity details and never fakes a public join address', async () => {
    const netRes = await fetch(`${BASE}/servers/${serverId}/network`, { headers: aliceHeaders() });
    const net: any = await netRes.json();
    expect(netRes.status).toBe(200);
    expect(net.localPort).toBe(localPort);
    expect(net.localAddress).toBe(`127.0.0.1:${localPort}`);
    expect(net.connectionMethod).toBe('direct');
    expect(Array.isArray(net.diagnostics)).toBe(true);
    expect(net.setupUrl).toBeTruthy();
    expect(net.tunnelsUrl).toBeTruthy();
    expect(net.publicAddress?.verified ?? false).toBe(false);
    expect(JSON.stringify(net)).not.toMatch(/secretEncrypted|secretKey/);

    const badMethod = await fetch(`${BASE}/servers/${serverId}/network`, {
      method: 'PATCH',
      headers: aliceHeaders(),
      body: JSON.stringify({ connectionMethod: 'playit' }),
    });
    expect(badMethod.status).toBe(400);
    expect(JSON.stringify(await badMethod.json())).toMatch(/tunnel/i);

    const direct = await fetch(`${BASE}/servers/${serverId}/network`, {
      method: 'PATCH',
      headers: aliceHeaders(),
      body: JSON.stringify({ connectionMethod: 'direct' }),
    });
    expect([200, 201]).toContain(direct.status);

    const checkRes = await fetch(`${BASE}/servers/${serverId}/tunnels/check`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ localPort, protocol: 'tcp' }),
    });
    const check: any = await checkRes.json();
    expect([200, 201]).toContain(checkRes.status);
    expect(check.live?.verified ?? false).toBe(false);
    expect(Array.isArray(check.diagnostics)).toBe(true);
  });

  it('keeps Cloudflare domain setup scoped, validated and token-safe without real credentials', async () => {
    const statusRes = await fetch(`${BASE}/servers/${serverId}/custom-domain`, { headers: aliceHeaders() });
    const status: any = await statusRes.json();
    expect(statusRes.status).toBe(200);
    expect(status.connected).toBe(false);
    expect(status.tokenConfigured).toBe(false);
    expect(status.domain).toBeNull();
    expect(status.joinable).toBe(false);
    expect(status.setupNote).toMatch(/does not create a public IP/i);
    expect(Array.isArray(status.tokenPermissions)).toBe(true);
    expect(status.tokenPermissions).toEqual(expect.arrayContaining(['Zone:Read', 'DNS:Edit']));

    const empty = await fetch(`${BASE}/servers/${serverId}/custom-domain/token`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ apiToken: '' }),
    });
    expect(empty.status).toBe(400);

    const badHost = await fetch(`${BASE}/servers/${serverId}/custom-domain/verify-zone`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ hostname: 'not a hostname' }),
    });
    expect(badHost.status).toBe(400);

    const disconnect = await fetch(`${BASE}/servers/${serverId}/custom-domain/token`, {
      method: 'DELETE',
      headers: aliceHeaders(),
    });
    expect(disconnect.status).toBe(200);
    expect(JSON.stringify(await disconnect.json())).not.toMatch(/apiToken|Bearer|secretEncrypted/i);
  });

  it('saves encrypted BYOK AI config, tests connection, streams chat, persists history and approves an action', async () => {
    const saveRes = await fetch(`${BASE}/servers/${serverId}/ai/config`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({
        providerName: 'Mock Provider',
        provider: 'openai',
        baseUrl: `http://127.0.0.1:${mockPort}/v1`,
        model: 'mock-model',
        apiKey: SECRET_AI_KEY,
        safetyMode: 'tools',
        temperature: 0.2,
        maxTokens: 256,
      }),
    });
    const saved: any = await saveRes.json();
    expect([200, 201]).toContain(saveRes.status);
    expect(saved).toMatchObject({ configured: true, providerName: 'Mock Provider', provider: 'openai', model: 'mock-model', apiKeySet: true });
    expect(JSON.stringify(saved)).not.toContain(SECRET_AI_KEY);
    expect(saved.apiKey).toBeUndefined();

    const configRes = await fetch(`${BASE}/servers/${serverId}/ai/config`, { headers: aliceHeaders() });
    const config: any = await configRes.json();
    expect(config.configured).toBe(true);
    expect(config.apiKeySet).toBe(true);
    expect(config.params).toMatchObject({ temperature: 0.2, maxTokens: 256 });
    expect(JSON.stringify(config)).not.toContain(SECRET_AI_KEY);
    expect(config.apiKey).toBeUndefined();

    // Public settings endpoint must never expose the saved key either.
    const publicSettings = await fetch(`${BASE}/settings/public`).then((r) => r.text()).catch(() => '');
    expect(publicSettings).not.toContain(SECRET_AI_KEY);

    const testRes = await fetch(`${BASE}/servers/${serverId}/ai/config/test`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({}),
    });
    const tested: any = await testRes.json();
    expect([200, 201]).toContain(testRes.status);
    expect(tested.ok).toBe(true);
    expect(JSON.stringify(tested)).not.toContain(SECRET_AI_KEY);

    const chatRes = await fetch(`${BASE}/servers/${serverId}/ai/chat/stream`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({ message: 'Change my server MOTD to Approved MOTD from AI' }),
    });
    expect(chatRes.status).toBe(201);
    const raw = await chatRes.text();
    const events = parseSseEvents(raw);
    expect(events.some((e) => e.type === 'conversation' && e.conversationId)).toBe(true);
    expect(events.some((e) => e.type === 'tool_started' && e.tool === 'set_server_motd')).toBe(true);
    expect(events.some((e) => e.type === 'text' && /proposed/i.test(e.text))).toBe(true);
    const actionEvent = events.find((e) => e.type === 'action');
    expect(actionEvent?.action).toMatchObject({ toolName: 'set_server_motd', status: 'pending' });
    const conversationId = events.find((e) => e.type === 'conversation').conversationId;
    const actionId = actionEvent.action.id;
    expect(JSON.stringify(events)).not.toContain(SECRET_AI_KEY);

    // History persists.
    const convRes = await fetch(`${BASE}/servers/${serverId}/ai/conversations`, { headers: aliceHeaders() });
    const conversations: any[] = await convRes.json();
    expect(conversations.some((c) => c.id === conversationId)).toBe(true);
    const msgRes = await fetch(`${BASE}/servers/${serverId}/ai/conversations/${conversationId}/messages`, { headers: aliceHeaders() });
    const messages: any = await msgRes.json();
    expect(messages.messages.some((m: any) => m.role === 'user' && /MOTD/.test(m.content))).toBe(true);
    expect(messages.messages.some((m: any) => m.role === 'assistant' && /proposed/i.test(m.content))).toBe(true);
    expect(messages.actions.some((a: any) => a.id === actionId && a.status === 'pending')).toBe(true);

    // Another user cannot approve the owner's action.
    const bobApprove = await fetch(`${BASE}/servers/${serverId}/ai/actions/${actionId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bobToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(bobApprove.status).toBe(403);

    // Owner approves: the real backend action changes the stored MOTD.
    const approveRes = await fetch(`${BASE}/servers/${serverId}/ai/actions/${actionId}/approve`, {
      method: 'POST',
      headers: aliceHeaders(),
      body: JSON.stringify({}),
    });
    const approved: any = await approveRes.json();
    expect([200, 201]).toContain(approveRes.status);
    expect(approved.ok).toBe(true);
    expect(approved.action.status).toBe('completed');

    const serverRes = await fetch(`${BASE}/servers/${serverId}`, { headers: aliceHeaders() });
    const server: any = await serverRes.json();
    expect(JSON.stringify(server.settings?.properties ?? {})).toContain('Approved MOTD from AI');

    const actionsRes = await fetch(`${BASE}/servers/${serverId}/ai/actions`, { headers: aliceHeaders() });
    const actions: any[] = await actionsRes.json();
    expect(actions.some((a) => a.id === actionId && a.status === 'completed')).toBe(true);
  }, 60000);
});

export {};
