// Shared address helpers for node and server forms.
// Accept names, subdomains/FQDNs and IPv4 addresses; bind/join fields also
// accept a port (for example 0.0.0.0:19100 or play.example.com:25565).

const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'

export function isValidHostName(value: string): boolean {
  let host = value.trim().toLowerCase()
  if (!host || host.length > 255) return false
  host = host.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '')
  if (!host || /[\s@/]/.test(host)) return false
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return host.split('.').every((part) => Number(part) >= 0 && Number(part) <= 255)
  }
  const labels = host.split('.')
  if (labels.length > 127) return false
  return labels.every((label) => new RegExp(`^${LABEL}$`).test(label))
}

export function splitHostPort(value: string): { host: string; port?: number } | null {
  let text = value.trim().toLowerCase()
  if (!text) return null
  text = text.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  let port: number | undefined
  const match = text.match(/^(.*):(\d{1,5})$/)
  if (match) {
    text = match[1]
    const parsed = Number(match[2])
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) return null
    port = parsed
  }
  if (!isValidHostName(text)) return null
  return port ? { host: text, port } : { host: text }
}

export function isValidHostAddress(value: string): boolean {
  return splitHostPort(value) !== null
}

export const HOST_INPUT_HINT = 'Enter a name, subdomain or IPv4 address, for example node-03.example.com, my-node or 203.0.113.10.'
export const BIND_INPUT_HINT = 'Enter a name, subdomain, IPv4 or host:port, for example 0.0.0.0, 0.0.0.0:19100 or play.example.com.'
export const JOIN_INPUT_HINT = 'Use an IPv4, subdomain or hostname with an optional port, for example 203.0.113.10:25565 or play.example.com.'
