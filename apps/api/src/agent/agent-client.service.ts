import { Injectable } from '@nestjs/common';
import { prisma } from '../prisma';
import * as crypto from 'crypto';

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

  private async signedFetch(nodeId: string, method: string, path: string, body?: any): Promise<Response> {
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node) throw new Error('Node not found');
    const secret = node.agentSecret;
    if (!secret) throw new Error('Node not enrolled');
    const base = node.privateAddress || node.publicAddress;
    if (!base) throw new Error('Node has no reachable address');
    const url = `http://${base}:8443${path}`;
    const timestamp = Date.now().toString();
    const nonce = crypto.randomBytes(16).toString('hex');
    const bodyStr = body !== undefined && method !== 'GET' && method !== 'DELETE' ? JSON.stringify(body) : (body === undefined ? '' : JSON.stringify(body));
    const signature = this.sign(secret, method, path, timestamp, nonce, bodyStr);
    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Node-Id': nodeId,
          'X-Timestamp': timestamp,
          'X-Nonce': nonce,
          'X-Signature': signature,
        },
        body: method === 'GET' ? undefined : (bodyStr || undefined),
      });
      if (!res.ok && res.status >= 500) {
        await prisma.node.update({ where: { id: nodeId }, data: { status: 'offline', lastHeartbeat: node.lastHeartbeat } }).catch(() => {});
      }
      return res;
    } catch (err) {
      await prisma.node.update({ where: { id: nodeId }, data: { status: 'offline' } }).catch(() => {});
      throw err;
    }
  }

  async request(nodeId: string, method: string, path: string, body?: any) {
    const res = await this.signedFetch(nodeId, method, path, body);
    if (!res.ok) throw new Error(`Agent ${res.status}: ${await res.text()}`);
    return res.json().catch(() => ({}));
  }

  async text(nodeId: string, method: string, path: string): Promise<string> {
    const res = await this.signedFetch(nodeId, method, path);
    if (!res.ok) throw new Error(`Agent ${res.status}: ${await res.text()}`);
    return res.text();
  }

  health(nodeId: string) { return this.request(nodeId, 'GET', '/health'); }
  system(nodeId: string) { return this.request(nodeId, 'GET', '/system'); }

  createContainer(nodeId: string, payload: any) { return this.request(nodeId, 'POST', '/servers', payload); }
  startServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/start`, {}); }
  stopServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/stop`, {}); }
  restartServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/restart`, {}); }
  killServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/kill`, {}); }
  removeServer(nodeId: string, serverId: string) { return this.request(nodeId, 'DELETE', `/servers/${serverId}`); }
  statsServer(nodeId: string, serverId: string) { return this.request(nodeId, 'GET', `/servers/${serverId}/stats`); }
  stateServer(nodeId: string, serverId: string): Promise<{ state: string; running?: boolean; exitCode?: number }> {
    return this.request(nodeId, 'GET', `/servers/${serverId}/state`);
  }
  logsServer(nodeId: string, serverId: string, tail = 200): Promise<string> {
    return this.text(nodeId, 'GET', `/servers/${serverId}/logs?tail=${tail}`);
  }
  commandServer(nodeId: string, serverId: string, command: string): Promise<{ output?: string }> {
    return this.request(nodeId, 'POST', `/servers/${serverId}/command`, { command });
  }
  execServer(nodeId: string, serverId: string, cmd: string[]) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/exec`, { cmd });
  }

  backupCreate(nodeId: string, serverId: string, name: string): Promise<{ location: string; checksum: string; size: number }> {
    return this.request(nodeId, 'POST', `/servers/${serverId}/backups`, { name });
  }
  backupRestore(nodeId: string, serverId: string, location: string) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/backups/restore`, { location });
  }
  backupDelete(nodeId: string, serverId: string, location: string) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/backups/delete`, { location });
  }
  backupVerify(nodeId: string, serverId: string, location: string, checksum: string): Promise<{ ok: boolean; checksum: string }> {
    return this.request(nodeId, 'POST', `/servers/${serverId}/backups/verify`, { location, checksum });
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
    return this.request(nodeId, 'PUT', `/servers/${serverId}/files/content?path=${encodeURIComponent(path)}`, body);
  }
  fileDelete(nodeId: string, serverId: string, path: string) {
    return this.request(nodeId, 'DELETE', `/servers/${serverId}/files?path=${encodeURIComponent(path)}`);
  }
  fileMkdir(nodeId: string, serverId: string, path: string) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/files/mkdir?path=${encodeURIComponent(path)}`, {});
  }
  fileRename(nodeId: string, serverId: string, from: string, to: string) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/files/rename?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {});
  }
  // PlayIt agent lifecycle on the node host. Secrets are sent in signed bodies and never logged or echoed.
  playitStatus(nodeId: string, localPort?: number) {
    const suffix = localPort ? `?port=${localPort}` : '';
    return this.request(nodeId, 'GET', `/playit/status${suffix}`);
  }
  playitInstall(nodeId: string, secretKey: string) {
    return this.request(nodeId, 'POST', '/playit/install', { secretKey });
  }
  playitRemove(nodeId: string) {
    return this.request(nodeId, 'POST', '/playit/remove', {});
  }
  playitTest(nodeId: string, body: { localPort?: number; protocol?: string; publicHost?: string; publicPort?: number }) {
    return this.request(nodeId, 'POST', '/playit/test', body);
  }

  fileDownload(nodeId: string, serverId: string, path: string): Promise<Buffer> {
    return this.signedFetch(nodeId, 'GET', `/servers/${serverId}/files/download?path=${encodeURIComponent(path)}`).then(async (res) => {
      if (!res.ok) throw new Error(`Agent ${res.status}: ${await res.text()}`);
      return Buffer.from(await res.arrayBuffer());
    });
  }
}
