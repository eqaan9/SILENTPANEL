import { Injectable } from '@nestjs/common';
import { prisma } from '../prisma';
import { effectiveNodeStatus } from '../nodes/node-status';
import * as crypto from 'crypto';

const DEFAULT_TIMEOUT_MS = 30000;
// A direct call is only a fast path. If the node address does not answer in
// this window, the panel falls back to the outbound command channel.
const DIRECT_TIMEOUT_MS = 30000;
// How long the panel waits for an outbound agent to pick up a queued command.
// A live agent polls every few seconds, so a miss means the agent is not running.
const PICKUP_TIMEOUT_MS = (() => {
  const raw = Number(process.env.AGENT_COMMAND_PICKUP_TIMEOUT_MS);
  return Number.isFinite(raw) && raw >= 500 ? raw : 8000;
})();
const RESULT_POLL_INTERVAL_MS = 150;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface AgentResult {
  status: number;
  bytes: Buffer;
  text: string;
}

@Injectable()
export class AgentClientService {
  async getNodeSecret(nodeId: string): Promise<string> {
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node?.agentSecret) throw new Error('Node has no agent secret');
    return node.agentSecret;
  }

  sign(secret: string, method: string, path: string, timestamp: string, nonce: string, body: string) {
    const payload = `${method.toUpperCase()}\n${path}\n${timestamp}\n${nonce}\n${body}`;
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  }

  // Direct mode: the panel calls the agent's authenticated API on <address>:<servicePort>.
  // The address may be behind an HTTPS reverse proxy (for example Cloudflare),
  // so a plain-HTTP response from an HTTPS port is retried over HTTPS.
  private async directFetch(node: any, method: string, path: string, bodyStr: string, timeoutMs: number): Promise<AgentResult> {
    const rawAddress = String(node.privateAddress || '').trim();
    let explicitScheme: string | null = null;
    let base = rawAddress;
    if (/^https:\/\//i.test(base)) { explicitScheme = 'https'; base = base.replace(/^https:\/\//i, ''); }
    else if (/^http:\/\//i.test(base)) { explicitScheme = 'http'; base = base.replace(/^http:\/\//i, ''); }
    base = base.replace(/\/.*$/, '');
    let port = Number(node.servicePort) || 8443;
    const portMatch = base.match(/^(.*):(\d{1,5})$/);
    if (portMatch && !base.includes(']')) {
      base = portMatch[1];
      const parsedPort = Number(portMatch[2]);
      if (Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535) port = parsedPort;
    }
    const tryFetch = async (scheme: string): Promise<AgentResult> => {
      const url = `${scheme}://${base}:${port}${path}`;
      const timestamp = Date.now().toString();
      const nonce = crypto.randomBytes(16).toString('hex');
      const signature = this.sign(node.agentSecret, method, path, timestamp, nonce, bodyStr);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, DIRECT_TIMEOUT_MS));
      try {
        const res = await fetch(url, {
          method,
          headers: {
            'Content-Type': 'application/json',
            'X-Node-Id': node.id,
            'X-Timestamp': timestamp,
            'X-Nonce': nonce,
            'X-Signature': signature,
          },
          body: method === 'GET' ? undefined : bodyStr || undefined,
          signal: controller.signal,
        });
        const bytes = Buffer.from(await res.arrayBuffer());
        return { status: res.status, bytes, text: bytes.toString('utf8') };
      } catch (err: any) {
        throw new Error(`Could not reach node agent at ${base}:${port}: ${err?.message ?? err}`);
      } finally {
        clearTimeout(timer);
      }
    };
    const preferHttps = explicitScheme === 'https' || (!explicitScheme && String(node.tlsStatus || '').toLowerCase() === 'verified');
    const first = preferHttps ? 'https' : 'http';
    const second = first === 'https' ? 'http' : 'https';
    const res = await tryFetch(first);
    if (res.status >= 200 && res.status < 300) return res;
    const httpsSignal = [301, 302, 307, 308].includes(res.status) || /plain HTTP request was sent to HTTPS port|https port/i.test(res.text);
    if (first === 'http' && httpsSignal) {
      const retry = await tryFetch(second);
      if (retry.status >= 200 && retry.status < 300) return retry;
      return retry;
    }
    return res;
  }

  // Outbound mode: the panel queues a command; the agent picks it up on its next
  // poll, executes it, and posts the result back. No inbound port is needed.
  private async queueCommand(node: any, method: string, path: string, bodyStr: string, timeoutMs: number): Promise<AgentResult> {
    const created = await prisma.nodeCommand.create({
      data: { nodeId: node.id, method, path, body: bodyStr },
    });
    let current: any = created;

    const pickupDeadline = Date.now() + PICKUP_TIMEOUT_MS;
    while (current.status === 'pending') {
      if (Date.now() >= pickupDeadline) {
        await prisma.nodeCommand
          .updateMany({ where: { id: created.id, status: 'pending' }, data: { status: 'failed', error: 'Node agent is not connected', completedAt: new Date() } })
          .catch(() => {});
        throw new Error('Node agent is not connected. Check that silentagent is running on the node.');
      }
      await sleep(RESULT_POLL_INTERVAL_MS);
      current = (await prisma.nodeCommand.findUnique({ where: { id: created.id } })) ?? current;
    }

    const resultDeadline = Date.now() + timeoutMs;
    while (current.status === 'running') {
      if (Date.now() >= resultDeadline) {
        await prisma.nodeCommand
          .updateMany({ where: { id: created.id, status: 'running' }, data: { status: 'failed', error: 'Agent command timed out', completedAt: new Date() } })
          .catch(() => {});
        throw new Error(`Node agent did not finish the request within ${Math.round(timeoutMs / 1000)}s`);
      }
      await sleep(RESULT_POLL_INTERVAL_MS);
      current = (await prisma.nodeCommand.findUnique({ where: { id: created.id } })) ?? current;
    }

    if (current.status !== 'done') throw new Error(current.error || 'Node agent request failed');
    const response = String(current.response ?? '');
    const bytes = current.encoding === 'base64' ? Buffer.from(response, 'base64') : Buffer.from(response, 'utf8');
    const status = Number(current.httpStatus) || 0;
    if (status < 200 || status >= 300) {
      throw new Error(`Agent ${status}: ${bytes.toString('utf8')}`);
    }
    return { status, bytes, text: bytes.toString('utf8') };
  }

  private async call(nodeId: string, method: string, path: string, body?: any, opts: { timeoutMs?: number } = {}): Promise<AgentResult> {
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node) throw new Error('Node not found');
    if (!node.agentSecret) throw new Error('Node not enrolled');
    const upper = method.toUpperCase();
    const bodyStr = body === undefined ? '' : JSON.stringify(body);
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const useDirect = node.connectionMode === 'direct' && Boolean(String(node.privateAddress || '').trim());
    if (useDirect) {
      try {
        const res = await this.directFetch(node, upper, path, bodyStr, timeoutMs);
        if (res.status >= 200 && res.status < 300) {
          if (node.agentAddressSuspect) void this.setAddressSuspect(node.id, false);
          return res;
        }
        // A direct address can be behind a proxy that only speaks HTTPS (for
        // example Cloudflare returns 400 for plain HTTP). Fall back to the
        // outbound channel instead of failing the request.
        return await this.fallbackOutbound(node, upper, path, bodyStr, timeoutMs, `Agent ${res.status}: ${res.text}`);
      } catch (err: any) {
        return await this.fallbackOutbound(node, upper, path, bodyStr, timeoutMs, err?.message ?? String(err));
      }
    }
    // Outbound nodes must be online (fresh heartbeat/poll) before a command is queued.
    if (effectiveNodeStatus(node) !== 'online') throw new Error('Node is offline');
    return this.queueCommand(node, upper, path, bodyStr, timeoutMs);
  }

  private async setAddressSuspect(nodeId: string, suspect: boolean) {
    await prisma.node.update({ where: { id: nodeId }, data: { agentAddressSuspect: suspect } }).catch(() => {});
  }

  // Direct mode failed (wrong address, firewall or HTTPS-only proxy). If the
  // agent is alive on the outbound channel, use it and record that the direct
  // address is not reachable.
  private async fallbackOutbound(node: any, method: string, path: string, bodyStr: string, timeoutMs: number, directError: string): Promise<AgentResult> {
    if (effectiveNodeStatus(node) !== 'online') throw new Error(directError);
    try {
      const res = await this.queueCommand(node, method, path, bodyStr, timeoutMs);
      if (!node.agentAddressSuspect) void this.setAddressSuspect(node.id, true);
      return res;
    } catch (err: any) {
      throw new Error(`${directError}; outbound channel failed: ${err?.message ?? err}`);
    }
  }

  async request(nodeId: string, method: string, path: string, body?: any, opts?: { timeoutMs?: number }) {
    const res = await this.call(nodeId, method, path, body, opts);
    if (!res.text) return {};
    try {
      return JSON.parse(res.text);
    } catch {
      return {};
    }
  }

  async text(nodeId: string, method: string, path: string, opts?: { timeoutMs?: number }): Promise<string> {
    const res = await this.call(nodeId, method, path, undefined, opts);
    return res.text;
  }

  health(nodeId: string) { return this.request(nodeId, 'GET', '/health', undefined, { timeoutMs: 15000 }); }
  system(nodeId: string) { return this.request(nodeId, 'GET', '/system', undefined, { timeoutMs: 15000 }); }

  // Older agents (before 0.4.0) do not have /images/pull, but their container
  // create endpoint pulls the image itself. Treat that 404 as a skipped pull
  // so Java/software changes still work on nodes that have not updated yet.
  async pullImage(nodeId: string, image: string) {
    try {
      return await this.request(nodeId, 'POST', '/images/pull', { image }, { timeoutMs: 600000 });
    } catch (err: any) {
      const message = String(err?.message ?? err);
      if (message.includes('Agent 404') && message.includes('404 page not found')) {
        return { ok: true, skipped: true, reason: 'Node agent is older than 0.4.0; the image will be pulled during container creation.' };
      }
      throw err;
    }
  }
  async volumeClean(nodeId: string, serverId: string, payload: { paths?: string[]; globs?: string[]; allExceptBackups?: boolean }) {
    try {
      return await this.request(nodeId, 'POST', `/servers/${serverId}/volume/clean`, payload, { timeoutMs: 180000 });
    } catch (err: any) {
      const message = String(err?.message ?? err);
      if (message.includes('Agent 404') && message.includes('404 page not found')) {
        throw new Error('Node agent is older than 0.4.0. Update silentagent on the node to use volume cleanup, reinstall and software changes.');
      }
      throw err;
    }
  }
  createContainer(nodeId: string, payload: any) { return this.request(nodeId, 'POST', '/servers', payload, { timeoutMs: 300000 }); }
  startServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/start`, {}, { timeoutMs: 60000 }); }
  stopServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/stop`, {}, { timeoutMs: 60000 }); }
  restartServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/restart`, {}, { timeoutMs: 60000 }); }
  killServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/kill`, {}, { timeoutMs: 60000 }); }
  removeServer(nodeId: string, serverId: string) { return this.request(nodeId, 'DELETE', `/servers/${serverId}`, undefined, { timeoutMs: 60000 }); }
  statsServer(nodeId: string, serverId: string) { return this.request(nodeId, 'GET', `/servers/${serverId}/stats`, undefined, { timeoutMs: 20000 }); }
  tpsServer(nodeId: string, serverId: string) { return this.request(nodeId, 'GET', `/servers/${serverId}/tps`, undefined, { timeoutMs: 20000 }); }
  stateServer(nodeId: string, serverId: string): Promise<{ state: string; running?: boolean; exitCode?: number }> {
    return this.request(nodeId, 'GET', `/servers/${serverId}/state`, undefined, { timeoutMs: 15000 });
  }
  logsServer(nodeId: string, serverId: string, tail = 200): Promise<string> {
    return this.text(nodeId, 'GET', `/servers/${serverId}/logs?tail=${tail}`, { timeoutMs: 30000 });
  }
  commandServer(nodeId: string, serverId: string, command: string): Promise<{ output?: string }> {
    return this.request(nodeId, 'POST', `/servers/${serverId}/command`, { command }, { timeoutMs: 30000 });
  }
  execServer(nodeId: string, serverId: string, cmd: string[]) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/exec`, { cmd }, { timeoutMs: 30000 });
  }

  backupCreate(nodeId: string, serverId: string, name: string): Promise<{ location: string; checksum: string; size: number }> {
    return this.request(nodeId, 'POST', `/servers/${serverId}/backups`, { name }, { timeoutMs: 300000 });
  }
  backupRestore(nodeId: string, serverId: string, location: string) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/backups/restore`, { location }, { timeoutMs: 300000 });
  }
  backupDelete(nodeId: string, serverId: string, location: string) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/backups/delete`, { location }, { timeoutMs: 60000 });
  }
  backupVerify(nodeId: string, serverId: string, location: string, checksum: string): Promise<{ ok: boolean; checksum: string }> {
    return this.request(nodeId, 'POST', `/servers/${serverId}/backups/verify`, { location, checksum }, { timeoutMs: 300000 });
  }

  fileList(nodeId: string, serverId: string, path: string) {
    return this.request(nodeId, 'GET', `/servers/${serverId}/files?path=${encodeURIComponent(path)}`);
  }
  fileRead(nodeId: string, serverId: string, path: string) {
    return this.request(nodeId, 'GET', `/servers/${serverId}/files/content?path=${encodeURIComponent(path)}`);
  }
  fileWrite(nodeId: string, serverId: string, path: string, content: string, base64?: string) {
    const body: any = {};
    if (base64) body.base64 = base64; else body.content = content;
    // Volume-helper writes pull a small helper image on first use, so allow more time.
    return this.request(nodeId, 'PUT', `/servers/${serverId}/files/content?path=${encodeURIComponent(path)}`, body, { timeoutMs: 120000 });
  }
  fileAppend(nodeId: string, serverId: string, path: string, base64: string) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/files/append?path=${encodeURIComponent(path)}`, { data: base64 }, { timeoutMs: 120000 });
  }
  fileMerge(nodeId: string, serverId: string, uploadId: string, finalPath: string) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/files/upload/merge`, { uploadId, finalPath }, { timeoutMs: 120000 });
  }
  fileUploadCleanup(nodeId: string, serverId: string, uploadId: string) {
    return this.request(nodeId, 'DELETE', `/servers/${serverId}/files/upload?uploadId=${encodeURIComponent(uploadId)}`, undefined, { timeoutMs: 120000 });
  }
  fileDelete(nodeId: string, serverId: string, path: string) {
    return this.request(nodeId, 'DELETE', `/servers/${serverId}/files?path=${encodeURIComponent(path)}`, undefined, { timeoutMs: 120000 });
  }
  fileMkdir(nodeId: string, serverId: string, path: string) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/files/mkdir?path=${encodeURIComponent(path)}`, {}, { timeoutMs: 120000 });
  }
  fileRename(nodeId: string, serverId: string, from: string, to: string) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/files/rename?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {});
  }
  // PlayIt agent lifecycle on the node host. Secrets are sent in signed/queued bodies and never logged or echoed.
  playitStatus(nodeId: string, localPort?: number) {
    const suffix = localPort ? `?port=${localPort}` : '';
    return this.request(nodeId, 'GET', `/playit/status${suffix}`, undefined, { timeoutMs: 30000 });
  }
  playitInstall(nodeId: string, secretKey: string) {
    return this.request(nodeId, 'POST', '/playit/install', { secretKey }, { timeoutMs: 180000 });
  }
  playitRemove(nodeId: string) {
    return this.request(nodeId, 'POST', '/playit/remove', {}, { timeoutMs: 60000 });
  }
  playitTest(nodeId: string, body: { localPort?: number; protocol?: string; publicHost?: string; publicPort?: number }) {
    return this.request(nodeId, 'POST', '/playit/test', body, { timeoutMs: 60000 });
  }

  async fileDownload(nodeId: string, serverId: string, path: string): Promise<Buffer> {
    const res = await this.call(nodeId, 'GET', `/servers/${serverId}/files/download?path=${encodeURIComponent(path)}`, undefined, { timeoutMs: 120000 });
    return res.bytes;
  }
}
