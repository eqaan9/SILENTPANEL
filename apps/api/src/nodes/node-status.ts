// Single source of truth for node online/offline status.
//
// A node is online when an agent has enrolled (has a secret) and we have proof
// of life (an agent heartbeat/poll or a successful reachability probe) that is
// fresh. Stored status values are only used for explicit states: pending (not
// enrolled), error (operator-visible failure) and maintenance.

export const NODE_HEARTBEAT_TIMEOUT_MS = (() => {
  const raw = Number(process.env.NODE_HEARTBEAT_TIMEOUT_MS);
  return Number.isFinite(raw) && raw >= 5000 ? raw : 60000;
})();

export type EffectiveNodeStatus = 'online' | 'offline' | 'pending' | 'maintenance' | 'reconnecting' | 'error';

export interface NodeStatusInput {
  status?: string | null;
  maintenance?: boolean | null;
  agentSecret?: string | null;
  lastHeartbeat?: Date | string | null;
}

export function isHeartbeatFresh(node: NodeStatusInput, now = Date.now()): boolean {
  if (!node.lastHeartbeat) return false;
  const t = new Date(node.lastHeartbeat).getTime();
  return Number.isFinite(t) && now - t <= NODE_HEARTBEAT_TIMEOUT_MS;
}

export function effectiveNodeStatus(node: NodeStatusInput, now = Date.now()): EffectiveNodeStatus {
  if (node.maintenance) return 'maintenance';
  if (!node.agentSecret) {
    if (node.status === 'error') return 'error';
    if (node.status === 'reconnecting') return 'reconnecting';
    return 'pending';
  }
  if (isHeartbeatFresh(node, now)) return 'online';
  return node.status === 'error' ? 'error' : 'offline';
}

// Hostname / FQDN or IPv4 address validation (not a URL).
const HOSTNAME_PATTERN = /^(?=.{1,255}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;

function parseIPv4(value: string): boolean | null {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) return null;
  const parts = value.split('.').map(Number);
  if (parts.some((p) => p < 0 || p > 255)) return false;
  return true;
}

// Operator input: a name, a subdomain/FQDN or an IPv4 address. Single-label
// names (for example "node-1") and wildcard bind IPv4 (0.0.0.0) are allowed.
export function normalizeHostname(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let host = value.trim().toLowerCase();
  if (!host) return null;
  host = host.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '');
  if (!host || host.length > 255 || /[\s@]/.test(host)) return null;
  const ip = parseIPv4(host);
  if (ip === true) return host;
  if (ip === false) return null;
  if (!HOSTNAME_PATTERN.test(host)) return null;
  return host;
}

// Address accepted by bind/allocation fields: a hostname, FQDN or IPv4 with an
// optional port (for example 0.0.0.0, 0.0.0.0:19100 or play.example.com).
export function normalizeHostAddress(value: unknown): { host: string; port?: number } | null {
  if (typeof value !== 'string') return null;
  let text = value.trim().toLowerCase();
  if (!text) return null;
  text = text.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  let port: number | undefined;
  const match = text.match(/^(.*):(\d{1,5})$/);
  if (match) {
    text = match[1];
    const parsed = Number(match[2]);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) return null;
    port = parsed;
  }
  const host = normalizeHostname(text);
  if (!host) return null;
  return port ? { host, port } : { host };
}

// Hostname reported by the agent OS can be a single label (for example "vps-123").
export function normalizeAgentHostname(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const host = value.trim().toLowerCase();
  if (!host || host.length > 255) return null;
  if (parseIPv4(host) === true) return host;
  if (!HOSTNAME_PATTERN.test(host)) return null;
  return host;
}
