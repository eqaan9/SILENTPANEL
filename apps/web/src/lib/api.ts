const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3101/api/v1';

export function getToken(): string | null {
  return localStorage.getItem('sp_token');
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem('sp_token', token);
  else localStorage.removeItem('sp_token');
}

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string>),
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let message = text || `Request failed (${res.status})`;
    try {
      const parsed = JSON.parse(text);
      if (parsed?.message) message = Array.isArray(parsed.message) ? parsed.message.join(', ') : String(parsed.message);
    } catch {
      // keep raw text
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const authApi = {
  login: (email: string, password: string) => api<{ user: any; accessToken: string }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (username: string, email: string, password: string) => api<{ user: any; accessToken: string }>('/auth/register', { method: 'POST', body: JSON.stringify({ username, email, password }) }),
  me: () => api<any>('/auth/me'),
};

export const nodesApi = {
  list: () => api<any[]>('/nodes'),
  get: (id: string) => api<any>(`/nodes/${id}`),
  create: (dto: any) => api<any>('/nodes', { method: 'POST', body: JSON.stringify(dto) }),
  update: (id: string, dto: any) => api<any>(`/nodes/${id}`, { method: 'PATCH', body: JSON.stringify(dto) }),
  remove: (id: string) => api<void>(`/nodes/${id}`, { method: 'DELETE' }),
};

export const allocationsApi = {
  list: (params?: { nodeId?: string; serverId?: string; assigned?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.nodeId) qs.set('nodeId', params.nodeId);
    if (params?.serverId) qs.set('serverId', params.serverId);
    if (params?.assigned !== undefined) qs.set('assigned', String(params.assigned));
    const q = qs.toString();
    return api<any[]>(`/allocations${q ? '?' + q : ''}`);
  },
  create: (dto: any) => api<any>('/allocations', { method: 'POST', body: JSON.stringify(dto) }),
  createRange: (dto: any) => api<any>('/allocations/range', { method: 'POST', body: JSON.stringify(dto) }),
  assign: (id: string, serverId: string) => api<any>(`/allocations/${id}/assign`, { method: 'PATCH', body: JSON.stringify({ serverId }) }),
  unassign: (id: string) => api<any>(`/allocations/${id}/unassign`, { method: 'PATCH' }),
  remove: (id: string) => api<void>(`/allocations/${id}`, { method: 'DELETE' }),
};

export const serversApi = {
  list: () => api<any[]>('/servers'),
  get: (id: string) => api<any>(`/servers/${id}`),
  create: (dto: any) => api<any>('/servers', { method: 'POST', body: JSON.stringify(dto) }),
  remove: (id: string) => api<void>(`/servers/${id}`, { method: 'DELETE' }),
  start: (id: string) => api<any>(`/servers/${id}/start`, { method: 'POST' }),
  stop: (id: string) => api<any>(`/servers/${id}/stop`, { method: 'POST' }),
  restart: (id: string) => api<any>(`/servers/${id}/restart`, { method: 'POST' }),
  reinstall: (id: string, body?: { software?: string; version?: string }) => api<any>(`/servers/${id}/reinstall`, { method: 'POST', body: JSON.stringify(body || {}) }),
  updateSettings: (id: string, body: any) => api<any>(`/servers/${id}/settings`, { method: 'PATCH', body: JSON.stringify(body) }),
  marketplaceInstall: (serverId: string, body: { provider: string; projectId: string; type: 'plugin' | 'mod' | 'modpack'; gameVersion?: string; loader?: string }) => api<any>(`/servers/${serverId}/marketplace/install`, { method: 'POST', body: JSON.stringify(body) }),
  kill: (id: string) => api<any>(`/servers/${id}/kill`, { method: 'POST' }),
  command: (id: string, command: string) => api<any>(`/servers/${id}/command`, { method: 'POST', body: JSON.stringify({ command }) }),
};

export const aiApi = {
  chat: (body: { message: string; serverId?: string; provider?: string; model?: string; baseUrl?: string; apiKey?: string }) =>
    api<{ reply: string; provider: string; model: string }>('/ai/chat', { method: 'POST', body: JSON.stringify(body) }),
};