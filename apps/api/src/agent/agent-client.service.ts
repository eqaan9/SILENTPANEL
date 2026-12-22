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

  async request(nodeId: string, method: string, path: string, body?: any) {
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node) throw new Error('Node not found');
    const secret = node.agentSecret;
    if (!secret) throw new Error('Node not enrolled');
    const base = node.privateAddress || node.publicAddress;
    const url = `http://${base}:8443${path}`;
    const timestamp = Date.now().toString();
    const nonce = crypto.randomBytes(16).toString('hex');
    const bodyStr = body ? JSON.stringify(body) : '';
    const signature = this.sign(secret, method, path, timestamp, nonce, bodyStr);

    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Node-Id': nodeId,
        'X-Timestamp': timestamp,
        'X-Nonce': nonce,
        'X-Signature': signature,
      },
      body: bodyStr || undefined,
    });
    if (!res.ok) throw new Error(`Agent ${res.status}: ${await res.text()}`);
    return res.json().catch(() => ({}));
  }

  health(nodeId: string) { return this.request(nodeId, 'GET', '/health'); }
  system(nodeId: string) { return this.request(nodeId, 'GET', '/system'); }

  createContainer(nodeId: string, payload: any) { return this.request(nodeId, 'POST', '/servers', payload); }
  startServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/start`); }
  stopServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/stop`); }
  restartServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/restart`); }
  killServer(nodeId: string, serverId: string) { return this.request(nodeId, 'POST', `/servers/${serverId}/kill`); }
  removeServer(nodeId: string, serverId: string) { return this.request(nodeId, 'DELETE', `/servers/${serverId}`); }
  statsServer(nodeId: string, serverId: string) { return this.request(nodeId, 'GET', `/servers/${serverId}/stats`); }
  async logsServer(nodeId: string, serverId: string): Promise<string> {
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node) throw new Error('Node not found');
    const secret = node.agentSecret;
    if (!secret) throw new Error('Node not enrolled');
    const base = node.privateAddress || node.publicAddress;
    const path = `/servers/${serverId}/logs`;
    const timestamp = Date.now().toString();
    const nonce = crypto.randomBytes(16).toString('hex');
    const bodyStr = '';
    const signature = this.sign(secret, 'GET', path, timestamp, nonce, bodyStr);
    const res = await fetch(`http://${base}:8443${path}`, {
      method: 'GET',
      headers: {
        'X-Node-Id': nodeId,
        'X-Timestamp': timestamp,
        'X-Nonce': nonce,
        'X-Signature': signature,
      },
    });
    if (!res.ok) throw new Error(`Agent ${res.status}: ${await res.text()}`);
    return res.text();
  }
  execServer(nodeId: string, serverId: string, cmd: string[]) {
    return this.request(nodeId, 'POST', `/servers/${serverId}/exec`, { cmd });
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
  async fileDownload(nodeId: string, serverId: string, path: string): Promise<Buffer> {
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node) throw new Error('Node not found');
    const secret = node.agentSecret;
    if (!secret) throw new Error('Node not enrolled');
    const base = node.privateAddress || node.publicAddress;
    const p = `/servers/${serverId}/files/download?path=${encodeURIComponent(path)}`;
    const timestamp = Date.now().toString();
    const nonce = crypto.randomBytes(16).toString('hex');
    const bodyStr = '';
    const signature = this.sign(secret, 'GET', p, timestamp, nonce, bodyStr);
    const res = await fetch(`http://${base}:8443${p}`, {
      method: 'GET',
      headers: {
        'X-Node-Id': nodeId,
        'X-Timestamp': timestamp,
        'X-Nonce': nonce,
        'X-Signature': signature,
      },
    });
    if (!res.ok) throw new Error(`Agent ${res.status}: ${await res.text()}`);
    const ab = await res.arrayBuffer();
    return Buffer.from(ab);
  }
}
