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

export function normalizeHostname(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const host = value.trim().toLowerCase();
  if (!host || host.length > 255 || host === 'localhost' || host === '127.0.0.1' || host === '::1') return null;
  if (!HOSTNAME_PATTERN.test(host)) return null;
  return host;
}
