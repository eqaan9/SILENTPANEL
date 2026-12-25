import { clamp, round, timeAgo } from '@/lib/utils'
import type { Node, Server, TelemetryConfig } from '@/types'

export const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

export function serverDiskUsedGb(server: Server) {
  const usedMb = server.latestMetric?.diskUsedMb
  if (usedMb === undefined || usedMb === null) return 0
  return round(usedMb / 1024, 1)
}

export interface ServerSnapshot {
  cpuPercent: number
  ramUsedGb: number
  ramPercent: number
  diskUsedGb: number
  diskPercent: number
  hasData: boolean
}

export function serverSnapshot(server: Server): ServerSnapshot {
  const memGb = server.memoryMb / 1024
  const metric = server.latestMetric
  const diskUsedGb = serverDiskUsedGb(server)
  if (!metric) {
    return {
      cpuPercent: 0,
      ramUsedGb: 0,
      ramPercent: 0,
      diskUsedGb,
      diskPercent: server.diskGb > 0 ? round((diskUsedGb / server.diskGb) * 100, 1) : 0,
      hasData: false,
    }
  }
  const ramUsedGb = round(metric.memoryUsedMb / 1024, 2)
  return {
    cpuPercent: round(metric.cpuPercent, 1),
    ramUsedGb,
    ramPercent: memGb > 0 ? round((ramUsedGb / memGb) * 100, 1) : 0,
    diskUsedGb,
    diskPercent: server.diskGb > 0 ? round((diskUsedGb / server.diskGb) * 100, 1) : 0,
    hasData: true,
  }
}

export function serverTelemetryConfig(server: Server): TelemetryConfig {
  const memGb = server.memoryMb / 1024
  return {
    kind: 'server',
    targetId: server.id,
    seed: server.id,
    active: server.status === 'running',
    offline: server.status === 'offline' || server.status === 'stopped' || server.status === 'starting',
    cpuBase: 0,
    cpuVariance: 0,
    ramBaseGb: 0,
    ramMaxGb: memGb,
    diskBaseGb: 0,
    diskMaxGb: server.diskGb,
    netBaseKbps: 0,
    maxPlayers: server.players.max,
  }
}

export function nodeTelemetryConfig(node: Node): TelemetryConfig {
  const stale = node.status !== 'online' && node.status !== 'pending'
  return {
    kind: 'node',
    targetId: node.id,
    seed: node.id,
    active: node.status === 'online',
    offline: stale || node.status === 'pending',
    cpuBase: 0,
    cpuVariance: 0,
    ramBaseGb: 0,
    ramMaxGb: node.memoryGb,
    diskBaseGb: 0,
    diskMaxGb: node.diskGb,
    netBaseKbps: 0,
    maxPlayers: 0,
  }
}

export function nodeAllocations(node: Node, servers: Server[], ignoreServerId?: string) {
  const attached = servers.filter((server) => server.nodeId === node.id && server.id !== ignoreServerId)
  const memoryUsedMb = attached.reduce((sum, server) => sum + server.memoryMb, 0)
  const cpuUsed = attached.reduce((sum, server) => sum + server.cpuCores, 0)
  const diskUsedGb = attached.reduce((sum, server) => sum + server.diskGb, 0)
  return {
    attached,
    serverCount: attached.length,
    memoryUsedMb,
    memoryFreeMb: Math.max(0, node.memoryGb * 1024 - memoryUsedMb),
    cpuUsed,
    cpuFree: Math.max(0, node.cpuCores - cpuUsed),
    diskUsedGb,
    diskFreeGb: Math.max(0, node.diskGb * 0.95 - diskUsedGb),
    memoryPercent: node.memoryGb > 0 ? round((memoryUsedMb / 1024 / node.memoryGb) * 100, 1) : 0,
    cpuPercent: node.cpuCores > 0 ? round((cpuUsed / node.cpuCores) * 100, 1) : 0,
    diskPercent: node.diskGb > 0 ? round((diskUsedGb / node.diskGb) * 100, 1) : 0,
  }
}

/** Online nodes are heartbeating, so their stored seed timestamp should read as live. */
export function nodeLastSeenLabel(node: Node, now = Date.now()) {
  if (node.status === 'online') return 'just now'
  return timeAgo(node.lastSeen, now)
}

export function serverStatusLabel(status: Server['status']) {
  if (status === 'running') return 'Online and accepting players'
  if (status === 'starting') return 'Booting the server process'
  if (status === 'stopped') return 'Server is stopped'
  return 'Node is unreachable'
}

export function allocatedResources(server: Server) {
  return {
    memory: `${round(server.memoryMb / 1024, 2)} GB`,
    cpu: `${server.cpuCores} vCPU`,
    disk: `${server.diskGb} GB`,
  }
}

export function clampPercent(value: number) {
  return clamp(value, 0, 100)
}
