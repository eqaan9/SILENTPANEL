import { Injectable, NotFoundException, ForbiddenException, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { prisma } from '../prisma';
import { IntegrationsService } from '../integrations/integrations.service';
import { ServersService } from '../servers/servers.service';
import { MarketplaceService } from '../marketplace/marketplace.service';
import { TunnelsService } from '../tunnels/tunnels.service';
import { BackupsService } from '../backups/backups.service';
import { AgentClientService } from '../agent/agent-client.service';

const PROVIDERS = ['openai', 'openai-compatible', 'gemini', 'openrouter', 'ollama'];
const READ_TOOLS = new Set(['get_server_info', 'get_server_logs', 'list_installed_plugins', 'get_server_config', 'get_network_info', 'read_server_file', 'list_server_files', 'search_modrinth']);
const MUTATING_TOOLS = new Set([
  'set_server_motd', 'update_server_settings', 'install_plugin', 'uninstall_plugin', 'write_plugin_config',
  'write_server_file', 'delete_server_file', 'start_server', 'stop_server', 'restart_server',
  'player_action', 'send_command', 'create_backup', 'change_minecraft_version', 'change_java_version',
  'reinstall_server', 'set_connection_method', 'associate_playit_tunnel',
]);
const ALLOWED_PROPERTY_KEYS = ['motd', 'maxPlayers', 'difficulty', 'gamemode', 'viewDistance', 'onlineMode', 'pvp', 'hardcore', 'whitelist', 'simulationDistance', 'levelName', 'levelSeed', 'allowNether', 'spawnProtection'];

type ServerAiConfig = {
  providerName: string;
  provider: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  safetyMode: string;
  params: { temperature?: number; maxTokens?: number };
};

type SseSend = (event: any) => void;

@Injectable()
export class AiServerService {
  constructor(
    private readonly integrations: IntegrationsService,
    private readonly servers: ServersService,
    private readonly marketplace: MarketplaceService,
    private readonly tunnels: TunnelsService,
    private readonly backups: BackupsService,
    private readonly agent: AgentClientService,
  ) {}

  private configKey(serverId: string) {
    return `ai:server:${serverId}`;
  }

  private async roleName(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: { select: { name: true } } } });
    return user?.role?.name ?? 'customer';
  }

  private isAdminRole(role: string) {
    return role === 'owner' || role === 'administrator';
  }

  private async access(serverId: string, userId: string) {
    const role = await this.roleName(userId);
    const admin = this.isAdminRole(role);
    const server = await prisma.server.findUnique({
      where: { id: serverId },
      include: {
        node: true,
        allocations: true,
        installedPlugins: true,
        installedMods: true,
        tunnels: { where: { status: { not: 'deleted' } } },
        _count: { select: { backups: true } },
      },
    });
    if (!server) throw new NotFoundException('Server not found');
    if (!admin && server.ownerId !== userId) throw new ForbiddenException('Not allowed');
    return { server, admin, role };
  }

  async assertAccess(serverId: string, userId: string) {
    await this.access(serverId, userId);
  }

  private defaultModel(provider: string) {
    switch (provider) {
      case 'gemini': return 'gemini-2.0-flash';
      case 'openrouter': return 'openai/gpt-4o-mini';
      case 'ollama': return 'llama3.1';
      default: return 'gpt-4o-mini';
    }
  }

  private defaultBaseUrl(provider: string) {
    if (provider === 'gemini') return 'https://generativelanguage.googleapis.com/v1beta';
    if (provider === 'openrouter') return 'https://openrouter.ai/api/v1';
    if (provider === 'ollama') return 'http://127.0.0.1:11434/v1';
    return 'https://api.openai.com/v1';
  }

  private envKey(provider: string): string | null {
    if (provider === 'gemini') return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || null;
    if (provider === 'openrouter') return process.env.OPENROUTER_API_KEY || null;
    if (provider === 'ollama') return 'local';
    return process.env.OPENAI_API_KEY || null;
  }

  private endpoint(cfg: { provider: string; baseUrl: string }, path: string) {
    let base = (cfg.baseUrl || this.defaultBaseUrl(cfg.provider)).replace(/\/$/, '');
    if (base.endsWith(path)) return base;
    return `${base}${path}`;
  }

  private async readRawConfig(userId: string, serverId: string): Promise<Partial<ServerAiConfig> | null> {
    const rec = await this.integrations.get(userId, this.configKey(serverId));
    if (!rec?.encryptedData) return null;
    try { return JSON.parse(rec.encryptedData); } catch { return null; }
  }

  private shapeConfig(cfg: Partial<ServerAiConfig> | null, serverId: string) {
    return {
      serverId,
      configured: Boolean(cfg?.apiKey),
      providerName: cfg?.providerName || cfg?.provider || '',
      provider: cfg?.provider || 'openai',
      model: cfg?.model || '',
      baseUrl: cfg?.baseUrl || '',
      safetyMode: cfg?.safetyMode || 'tools',
      params: cfg?.params ?? {},
      apiKeySet: Boolean(cfg?.apiKey),
      supportedProviders: PROVIDERS,
    };
  }

  async getConfig(serverId: string, userId: string) {
    await this.access(serverId, userId);
    const raw = await this.readRawConfig(userId, serverId);
    return this.shapeConfig(raw, serverId);
  }

  async saveConfig(serverId: string, userId: string, dto: {
    providerName?: string; provider?: string; model?: string; baseUrl?: string; apiKey?: string; safetyMode?: string;
    temperature?: number; maxTokens?: number; params?: { temperature?: number; maxTokens?: number };
  }) {
    await this.access(serverId, userId);
    const prev = (await this.readRawConfig(userId, serverId)) ?? {};
    const provider = String(dto.provider ?? prev.provider ?? 'openai').trim().toLowerCase();
    if (!PROVIDERS.includes(provider)) throw new BadRequestException(`Unsupported provider: ${provider}. Supported providers: ${PROVIDERS.join(', ')}.`);
    const baseUrl = String(dto.baseUrl ?? prev.baseUrl ?? '').trim();
    if (baseUrl && !/^https?:\/\//i.test(baseUrl)) throw new BadRequestException('API base URL must start with http:// or https://.');
    if (provider === 'openai-compatible' && !baseUrl) throw new BadRequestException('API base URL is required for an OpenAI-compatible provider.');
    if (baseUrl.length > 500) throw new BadRequestException('API base URL is too long.');
    const model = String(dto.model ?? prev.model ?? this.defaultModel(provider)).trim();
    if (!model) throw new BadRequestException('Model name is required.');
    if (model.length > 200) throw new BadRequestException('Model name is too long.');
    const apiKey = String(dto.apiKey ?? '').trim() || String(prev.apiKey ?? '');
    if (!apiKey) throw new BadRequestException('API key is required.');
    if (apiKey.length > 4000) throw new BadRequestException('API key is too long.');
    const safetyMode = dto.safetyMode !== undefined
      ? (['read-only', 'tools'].includes(String(dto.safetyMode)) ? String(dto.safetyMode) : 'tools')
      : (prev.safetyMode || 'tools');
    const rawParams = dto.params ?? {};
    const params: { temperature?: number; maxTokens?: number } = { ...(prev.params ?? {}) };
    const temperature = dto.temperature ?? rawParams.temperature;
    const maxTokens = dto.maxTokens ?? rawParams.maxTokens;
    if (temperature !== undefined) {
      const t = Number(temperature);
      if (!Number.isFinite(t) || t < 0 || t > 2) throw new BadRequestException('Temperature must be between 0 and 2.');
      params.temperature = t;
    }
    if (maxTokens !== undefined) {
      const m = Number(maxTokens);
      if (!Number.isFinite(m) || m < 1 || m > 131072) throw new BadRequestException('Max tokens must be between 1 and 131072.');
      params.maxTokens = Math.floor(m);
    }
    const providerName = String(dto.providerName ?? prev.providerName ?? provider).trim().slice(0, 60) || provider;
    const cfg: ServerAiConfig = { providerName, provider, model, baseUrl, apiKey, safetyMode, params };
    await this.integrations.save(userId, this.configKey(serverId), JSON.stringify(cfg));
    return this.shapeConfig(cfg, serverId);
  }

  async removeConfig(serverId: string, userId: string) {
    await this.access(serverId, userId);
    await this.integrations.remove(userId, this.configKey(serverId));
    return { configured: false, serverId, apiKeySet: false };
  }

  private redact(text: string, key?: string) {
    let out = String(text ?? '');
    if (key) out = out.split(key).join('[redacted]');
    out = out.replace(/[A-Za-z0-9_\-]{24,}/g, '[redacted]');
    return out.replace(/\s+/g, ' ').trim().slice(0, 500);
  }

  async testConfig(serverId: string, userId: string, dto: { providerName?: string; provider?: string; model?: string; baseUrl?: string; apiKey?: string; params?: { temperature?: number; maxTokens?: number } } = {}) {
    await this.access(serverId, userId);
    const prev = (await this.readRawConfig(userId, serverId)) ?? {};
    const provider = String(dto.provider ?? prev.provider ?? 'openai').trim().toLowerCase();
    if (!PROVIDERS.includes(provider)) throw new BadRequestException(`Unsupported provider: ${provider}.`);
    const baseUrl = String(dto.baseUrl ?? prev.baseUrl ?? '').trim();
    if (baseUrl && !/^https?:\/\//i.test(baseUrl)) throw new BadRequestException('API base URL must start with http:// or https://.');
    const model = String(dto.model ?? prev.model ?? this.defaultModel(provider)).trim();
    const key = String(dto.apiKey ?? '').trim() || String(prev.apiKey ?? '') || this.envKey(provider) || '';
    if (!key) throw new BadRequestException('Enter an API key or save your configuration first.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      if (provider === 'gemini') {
        const base = (baseUrl || this.defaultBaseUrl('gemini')).replace(/\/$/, '');
        const res = await fetch(`${base}/models?key=${encodeURIComponent(key)}`, { signal: controller.signal });
        const text = await res.text().catch(() => '');
        if (!res.ok) throw new BadRequestException(`Provider rejected the connection (${res.status}): ${this.redact(text, key)}`);
        let count = undefined;
        try { const data = JSON.parse(text); count = Array.isArray(data?.models) ? data.models.length : undefined; } catch {}
        return { ok: true, providerName: String(dto.providerName ?? prev.providerName ?? provider), provider, model, message: 'Connection successful', models: count };
      }
      const base = (baseUrl || this.defaultBaseUrl(provider)).replace(/\/$/, '');
      let res = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${key}` }, signal: controller.signal });
      if (res.status === 404 && provider !== 'openai') {
        res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1, stream: false }),
          signal: controller.signal,
        });
      }
      const text = await res.text().catch(() => '');
      if (!res.ok) throw new BadRequestException(`Provider rejected the connection (${res.status}): ${this.redact(text, key)}`);
      let count = undefined;
      try { const data = JSON.parse(text); count = Array.isArray(data?.data) ? data.data.length : undefined; } catch {}
      return { ok: true, providerName: String(dto.providerName ?? prev.providerName ?? provider), provider, model, message: 'Connection successful', models: count };
    } catch (e: any) {
      if (e instanceof BadRequestException) throw e;
      if (e?.name === 'AbortError') throw new BadRequestException('Connection test timed out. Check the API base URL and try again.');
      throw new BadRequestException(`Could not reach the AI provider: ${this.redact(e?.message ?? String(e), key)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  private async resolveChatConfig(userId: string, serverId: string, override?: { provider?: string; model?: string; baseUrl?: string; apiKey?: string }): Promise<ServerAiConfig> {
    let cfg: any = (await this.readRawConfig(userId, serverId)) ?? {};
    if (!cfg.apiKey && !override?.apiKey) {
      const userRec = await this.integrations.get(userId, 'ai');
      if (userRec?.encryptedData) {
        try { cfg = { ...JSON.parse(userRec.encryptedData), ...cfg }; } catch {}
      }
    }
    const provider = String(override?.provider ?? cfg.provider ?? 'openai').toLowerCase();
    const model = String(override?.model ?? cfg.model ?? this.defaultModel(provider));
    const baseUrl = String(override?.baseUrl ?? cfg.baseUrl ?? '');
    const apiKey = String(override?.apiKey ?? cfg.apiKey ?? this.envKey(provider) ?? '');
    if (!apiKey) throw new ServiceUnavailableException('AI is not configured for this server. Open AI configuration and save a provider, model and API key.');
    return {
      providerName: cfg.providerName || provider,
      provider,
      model,
      baseUrl,
      apiKey,
      safetyMode: cfg.safetyMode || 'read-only',
      params: cfg.params ?? {},
    };
  }

  private async listConversations(serverId: string, userId: string) {
    await this.access(serverId, userId);
    const rows = await prisma.aiConversation.findMany({
      where: { serverId, userId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { content: true, role: true } } },
    });
    return rows.map((c) => ({
      id: c.id, serverId: c.serverId, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt,
      preview: c.messages[0]?.content?.slice(0, 120) ?? '',
    }));
  }

  async conversations(serverId: string, userId: string) {
    return this.listConversations(serverId, userId);
  }

  async createConversation(serverId: string, userId: string, title?: string) {
    await this.access(serverId, userId);
    const clean = String(title ?? '').trim().slice(0, 80) || 'New conversation';
    return prisma.aiConversation.create({ data: { serverId, userId, title: clean } });
  }

  async messages(serverId: string, conversationId: string, userId: string) {
    await this.access(serverId, userId);
    const conv = await prisma.aiConversation.findFirst({ where: { id: conversationId, serverId, userId } });
    if (!conv) throw new NotFoundException('Conversation not found');
    const rows = await prisma.aiMessage.findMany({ where: { conversationId }, orderBy: { createdAt: 'asc' }, take: 200 });
    const actions = await prisma.aiAction.findMany({ where: { serverId, userId, conversationId }, orderBy: { createdAt: 'asc' } });
    return {
      conversation: { id: conv.id, title: conv.title, createdAt: conv.createdAt, updatedAt: conv.updatedAt },
      messages: rows.map((m) => ({ id: m.id, role: m.role, content: m.content, metadata: m.metadata, createdAt: m.createdAt })),
      actions: actions.map((a) => this.shapeAction(a)),
    };
  }

  private shapeAction(a: any) {
    return {
      id: a.id, serverId: a.serverId, conversationId: a.conversationId, toolName: a.toolName,
      args: a.toolArgs, summary: a.summary, status: a.status, result: a.result, error: a.error,
      createdAt: a.createdAt, decidedAt: a.decidedAt, completedAt: a.completedAt,
    };
  }

  async deleteConversation(serverId: string, conversationId: string, userId: string) {
    await this.access(serverId, userId);
    const conv = await prisma.aiConversation.findFirst({ where: { id: conversationId, serverId, userId } });
    if (!conv) throw new NotFoundException('Conversation not found');
    await prisma.aiConversation.delete({ where: { id: conversationId } });
    await prisma.aiAction.deleteMany({ where: { serverId, userId, conversationId, status: 'pending' } }).catch(() => {});
    return { ok: true };
  }

  async actions(serverId: string, userId: string) {
    await this.access(serverId, userId);
    const rows = await prisma.aiAction.findMany({ where: { serverId, userId }, orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map((a) => this.shapeAction(a));
  }

  private async contextFor(server: any) {
    const settings: any = server.settings ?? {};
    const props = settings.properties ?? {};
    let logs = '';
    let fileProps = '';
    let rootFiles = '';
    if (server.containerId) {
      try {
        const entries: any = await this.agent.fileList(server.nodeId, server.id, '/');
        if (Array.isArray(entries)) rootFiles = entries.slice(0, 80).map((e: any) => `${e.isDir ? 'dir' : 'file'} ${e.name}`).join(', ');
      } catch {}
    }
    if (server.containerId && server.state === 'running') {
      try {
        const res: any = await this.servers.logs(server.id, server.ownerId, true, 'owner', 60);
        logs = String(res?.logs ?? '').split('\n').slice(-60).join('\n').slice(-4000);
      } catch (e: any) {
        logs = `(logs unavailable: ${this.redact(e?.message ?? e, undefined)})`;
      }
      try {
        const file: any = await this.agent.fileRead(server.nodeId, server.id, '/server.properties');
        fileProps = String(file?.content ?? '').slice(0, 3000);
      } catch {}
    }
    const tunnels = (server.tunnels ?? []).map((t: any) => `${t.hostname}:${t.port} -> local ${t.localPort} (${t.status}, verified=${t.verified})`);
    const lines = [
      `Server: ${server.name} (id ${server.id})`,
      `State: ${server.state}${server.suspended ? ' (suspended)' : ''}`,
      `Software: ${server.software} ${server.version}${settings.build ? ` build ${settings.build}` : ''}, Java ${server.javaVersion}, image itzg/minecraft-server:java${server.javaVersion}`,
      `Limits: ${server.memoryMb} MB RAM, ${server.cpuLimit} vCPU, ${server.diskMb} MB disk`,
      `Node: ${server.node?.name} (connection mode ${server.node?.connectionMode}, address ${server.node?.publicAddress ?? server.node?.hostname ?? 'none'})`,
      `Primary allocation: ${(server.allocations ?? []).map((a: any) => `${a.ip}:${a.port}${a.id === server.primaryAllocationId ? ' (primary)' : ''}`).join(', ') || 'none'}`,
      `Installed plugins: ${(server.installedPlugins ?? []).map((p: any) => p.name).join(', ') || 'none'}`,
      `Installed mods: ${(server.installedMods ?? []).map((m: any) => m.name).join(', ') || 'none'}`,
      `Backups: ${server._count?.backups ?? 0}`,
      `Tunnels: ${tunnels.join('; ') || 'none'}`,
      `Stored server.properties: ${JSON.stringify(props)}`,
      rootFiles ? `Server root folder entries: ${rootFiles}` : '',
      fileProps ? `Live server.properties (first 3000 chars):\n${fileProps}` : '',
      logs ? `Recent console logs (last 60 lines):\n${logs}` : 'Console logs: not available because the server is not running.',
      'You only have access to this server through the panel tools. Never claim host shell access.',
    ];
    return lines.filter(Boolean).join('\n');
  }

  private toolDefs() {
    const fn = (name: string, description: string, properties: Record<string, any> = {}, required: string[] = []) => ({
      type: 'function',
      function: { name, description, parameters: { type: 'object', properties, required } },
    });
    return [
      fn('get_server_info', 'Read the current server software, version, runtime, state, limits, node, plugins and mods.'),
      fn('get_server_logs', 'Read recent console logs of the server.', { tail: { type: 'number', description: 'Number of lines (20-300)' } }),
      fn('list_installed_plugins', 'List installed plugins and mods.'),
      fn('get_server_config', 'Read stored server configuration (server.properties values).'),
      fn('read_server_file', 'Read any file inside the server data directory (for example /server.properties, /plugins/Essentials/config.yml, /world/...). Works while the server is stopped too.', { path: { type: 'string' } }, ['path']),
      fn('list_server_files', 'List files and folders in a directory inside the server data directory. Use / for the server root.', { path: { type: 'string', description: 'Folder path such as / or /plugins' } }),
      fn('search_modrinth', 'Search Modrinth for plugins or mods compatible with this server. Returns project ids/slugs you can pass to install_plugin.', { query: { type: 'string' }, type: { type: 'string', enum: ['plugin', 'mod'] } }, ['query']),
      fn('get_network_info', 'Read connection method, Playit tunnel status and join address.'),
      fn('set_server_motd', 'Propose changing the server MOTD (message of the day).', { motd: { type: 'string' } }, ['motd']),
      fn('update_server_settings', 'Propose changing server settings such as name, description, java flags, auto restart or game properties (motd, maxPlayers, difficulty, gamemode, viewDistance, onlineMode, pvp, hardcore, whitelist, simulationDistance, levelName, levelSeed, allowNether, spawnProtection).', { name: { type: 'string' }, description: { type: 'string' }, javaFlags: { type: 'string' }, autoRestart: { type: 'boolean' }, properties: { type: 'object' } }),
      fn('install_plugin', 'Propose installing a plugin or mod from Modrinth. Compatibility with the current Minecraft version and loader is checked before the proposal.', { projectId: { type: 'string' }, slug: { type: 'string' }, versionId: { type: 'string' }, type: { type: 'string', enum: ['plugin', 'mod'] } }),
      fn('uninstall_plugin', 'Propose removing an installed plugin or mod by record id.', { recordId: { type: 'string' }, type: { type: 'string', enum: ['plugin', 'mod'] } }, ['recordId']),
      fn('write_plugin_config', 'Propose writing a plugin or server config file. Allowed paths: /plugins/... or /config/...', { path: { type: 'string' }, content: { type: 'string' } }, ['path', 'content']),
      fn('write_server_file', 'Propose writing or creating any file inside the server data directory (creates parent folders automatically). Use for full server setup such as plugin configs, overrides and data folders. Protected folders (.silentpanel-backups, .silentpanel-uploads) cannot be changed.', { path: { type: 'string' }, content: { type: 'string' } }, ['path', 'content']),
      fn('delete_server_file', 'Propose deleting a file or folder inside the server data directory. Backups and the server root cannot be deleted.', { path: { type: 'string' } }, ['path']),
      fn('start_server', 'Propose starting the server.'),
      fn('stop_server', 'Propose stopping the server.'),
      fn('restart_server', 'Propose restarting the server.'),
      fn('player_action', 'Propose a player action: kick, ban, pardon, op, deop, whitelist_add, whitelist_remove.', { action: { type: 'string', enum: ['kick', 'ban', 'pardon', 'op', 'deop', 'whitelist_add', 'whitelist_remove'] }, player: { type: 'string' } }, ['action', 'player']),
      fn('send_command', 'Propose running a Minecraft console command.', { command: { type: 'string' } }, ['command']),
      fn('create_backup', 'Propose creating a server backup.', { name: { type: 'string' } }),
      fn('change_minecraft_version', 'Propose changing the Minecraft software and/or version. Compatibility warnings are shown before applying.', { software: { type: 'string' }, version: { type: 'string' }, javaVersion: { type: 'string' }, build: { type: 'string' }, backup: { type: 'boolean' } }, ['version']),
      fn('change_java_version', 'Propose changing the Java runtime. An incompatible runtime is rejected.', { javaVersion: { type: 'string' } }, ['javaVersion']),
      fn('reinstall_server', 'Propose a reinstall or reset: software (reinstall software), config (reset configuration), world (reset world) or full (full reinstall).', { mode: { type: 'string', enum: ['software', 'config', 'world', 'full'] }, backup: { type: 'boolean' } }, ['mode']),
      fn('set_connection_method', 'Propose changing the connection method to direct or playit.', { method: { type: 'string', enum: ['direct', 'playit'] } }, ['method']),
      fn('associate_playit_tunnel', 'Propose associating a Playit tunnel with the server.', { hostname: { type: 'string' }, port: { type: 'number' }, localPort: { type: 'number' }, name: { type: 'string' } }, ['hostname', 'port']),
    ];
  }

  private safeServerPath(pathInput: unknown, write = false) {
    let p = String(pathInput ?? '').trim() || '/';
    if (!p.startsWith('/')) p = `/${p}`;
    if (p.includes('..') || p.length > 240 || !/^[A-Za-z0-9._/~-]+$/.test(p)) {
      throw new BadRequestException('Invalid path. Use a path inside the server data directory.');
    }
    p = p.replace(/\/+$/, '') || '/';
    if (p === '/.silentpanel-backups' || p.startsWith('/.silentpanel-backups/') || p === '/.silentpanel-uploads' || p.startsWith('/.silentpanel-uploads/')) {
      throw new BadRequestException('Backup and temporary upload folders are protected.');
    }
    if (write && p === '/') throw new BadRequestException('Cannot write the server root folder itself.');
    return p;
  }

  private safeConfigPath(pathInput: unknown, write = false) {
    const p = this.safeServerPath(pathInput, write);
    if (write && !p.startsWith('/plugins/') && !p.startsWith('/config/')) {
      throw new BadRequestException('Config writes are limited to /plugins/... and /config/... paths.');
    }
    if (!write && !(p === '/server.properties' || p.startsWith('/plugins/') || p.startsWith('/config/'))) {
      throw new BadRequestException('Reads are limited to /server.properties, /plugins/... and /config/... paths.');
    }
    return p;
  }

  private async readTool(name: string, args: any, server: any): Promise<any> {
    switch (name) {
      case 'get_server_info':
        return {
          id: server.id, name: server.name, state: server.state, software: server.software, version: server.version,
          javaVersion: server.javaVersion, build: (server.settings as any)?.build ?? null,
          node: { name: server.node?.name, status: server.node?.status, connectionMode: server.node?.connectionMode },
          allocations: (server.allocations ?? []).map((a: any) => ({ ip: a.ip, port: a.port, primary: a.id === server.primaryAllocationId })),
          memoryMb: server.memoryMb, cpuLimit: server.cpuLimit, diskMb: server.diskMb,
          plugins: (server.installedPlugins ?? []).map((p: any) => ({ id: p.id, name: p.name })),
          mods: (server.installedMods ?? []).map((m: any) => ({ id: m.id, name: m.name })),
          backups: server._count?.backups ?? 0,
          properties: (server.settings as any)?.properties ?? {},
        };
      case 'get_server_logs': {
        if (!server.containerId) return { error: 'Server container is not created yet.' };
        const tail = Math.min(300, Math.max(20, Number(args?.tail) || 100));
        const res: any = await this.servers.logs(server.id, server.ownerId, true, 'owner', tail);
        return { state: res.state, logs: String(res.logs ?? '') };
      }
      case 'list_installed_plugins':
        return {
          plugins: await prisma.installedPlugin.findMany({ where: { serverId: server.id }, orderBy: { installedAt: 'desc' } }),
          mods: await prisma.installedMod.findMany({ where: { serverId: server.id }, orderBy: { installedAt: 'desc' } }),
        };
      case 'get_server_config':
        return { properties: (server.settings as any)?.properties ?? {}, note: 'These values are stored in the panel and written to server.properties when the server starts or settings are saved.' };
      case 'read_server_file': {
        const path = this.safeServerPath(args?.path, false);
        if (!server.containerId) return { error: 'Server container is not created yet.' };
        if (path === '/') {
          const entries: any = await this.agent.fileList(server.nodeId, server.id, '/');
          return { path, entries: Array.isArray(entries) ? entries : [] };
        }
        const res: any = await this.agent.fileRead(server.nodeId, server.id, path);
        return { path, content: String(res?.content ?? '').slice(0, 24000) };
      }
      case 'list_server_files': {
        if (!server.containerId) return { error: 'Server container is not created yet.' };
        const path = this.safeServerPath(args?.path ?? '/', false);
        const entries: any = await this.agent.fileList(server.nodeId, server.id, path);
        return { path, entries: Array.isArray(entries) ? entries.slice(0, 300) : [] };
      }
      case 'search_modrinth': {
        const software = String(server.software).toLowerCase();
        const family = ['fabric', 'forge', 'neoforge'].includes(software) ? 'mod' : ['paper', 'purpur', 'spigot'].includes(software) ? 'plugin' : 'none';
        const type = args?.type === 'mod' ? 'mod' : args?.type === 'plugin' ? 'plugin' : family;
        if (type === 'none') return { error: `${server.software} ${server.version} does not support plugins or mods.` };
        const query = String(args?.query ?? '').trim();
        if (!query) return { error: 'Search query is required.' };
        const results: any[] = await this.marketplace.search('modrinth', {
          query, gameVersion: server.version, loader: software, type, limit: 10,
        });
        return {
          type,
          results: (results ?? []).slice(0, 10).map((p: any) => ({
            projectId: p.id, slug: p.slug, title: p.title, description: String(p.description ?? '').slice(0, 180),
            downloads: p.downloads, categories: (p.categories ?? []).slice(0, 8),
          })),
        };
      }
      case 'get_network_info': {
        const res: any = await this.tunnels.network(server.id, server.ownerId, true);
        return {
          connectionMethod: res.connectionMethod, localAddress: res.localAddress, publicAddress: res.publicAddress,
          agent: res.agent, tunnels: res.tunnels, diagnostics: res.diagnostics,
        };
      }
      default:
        return { error: `Unknown read tool: ${name}` };
    }
  }

  private async propose(name: string, args: any, server: any): Promise<{ summary: string; args: any }> {
    const props: any = (server.settings as any)?.properties ?? {};
    const software = String(server.software).toLowerCase();
    switch (name) {
      case 'set_server_motd': {
        const motd = String(args?.motd ?? '').trim();
        if (!motd) throw new BadRequestException('MOTD cannot be empty.');
        const lines = motd.split('\n');
        if (lines.length > 2) throw new BadRequestException('The MOTD can have at most two lines.');
        if (lines.some((line) => line.replace(/§./g, '').length > 59)) throw new BadRequestException('Keep each MOTD line to 59 visible characters.');
        return { summary: `Change MOTD from "${String(props.motd ?? '')}" to "${motd}".`, args: { motd } };
      }
      case 'update_server_settings': {
        const clean: any = {};
        if (args?.name !== undefined) clean.name = String(args.name).trim();
        if (args?.description !== undefined) clean.description = String(args.description).slice(0, 300);
        if (args?.javaFlags !== undefined) clean.javaFlags = String(args.javaFlags).slice(0, 200);
        if (args?.autoRestart !== undefined) clean.autoRestart = Boolean(args.autoRestart);
        if (args?.properties && typeof args.properties === 'object') {
          const kept: any = {};
          for (const [k, v] of Object.entries(args.properties)) {
            if (!ALLOWED_PROPERTY_KEYS.includes(k)) throw new BadRequestException(`Unsupported server property: ${k}`);
            kept[k] = v;
          }
          if (Object.keys(kept).length) clean.properties = kept;
        }
        if (!Object.keys(clean).length) throw new BadRequestException('No supported setting was provided.');
        const changes: string[] = [];
        if (clean.name) changes.push(`name -> ${clean.name}`);
        if (clean.description !== undefined) changes.push('description');
        if (clean.javaFlags !== undefined) changes.push('javaFlags');
        if (clean.autoRestart !== undefined) changes.push(`autoRestart -> ${clean.autoRestart}`);
        for (const [k, v] of Object.entries(clean.properties ?? {})) changes.push(`${k}: ${String(props[k] ?? '')} -> ${String(v)}`);
        return { summary: `Update server settings: ${changes.join(', ')}.`, args: clean };
      }
      case 'install_plugin': {
        const family = ['fabric', 'forge', 'neoforge'].includes(software) ? 'mod' : ['paper', 'purpur', 'spigot'].includes(software) ? 'plugin' : 'none';
        if (family === 'none') throw new BadRequestException(`${server.software} ${server.version} does not support plugins or mods. Change the server software first.`);
        const type = args?.type ? String(args.type) : family;
        if (type !== family) throw new BadRequestException(`${server.software} ${server.version} supports ${family}s, not ${type}s.`);
        const projectRef = String(args?.projectId ?? args?.slug ?? '').trim();
        if (!projectRef) throw new BadRequestException('A Modrinth project id or slug is required.');
        if (!/^[A-Za-z0-9_-]+$/.test(projectRef)) throw new BadRequestException('Invalid Modrinth project id or slug.');
        const project: any = await this.marketplace.getProject('modrinth', projectRef);
        const versions: any[] = await this.marketplace.versions('modrinth', projectRef, { gameVersion: server.version, loader: software });
        if (!versions.length) throw new BadRequestException(`No compatible ${type} release of ${project?.title ?? projectRef} was found for Minecraft ${server.version} on ${server.software}. Nothing will be installed.`);
        const wanted = args?.versionId ? versions.find((v) => String(v.id) === String(args.versionId)) : versions[0];
        if (!wanted) throw new BadRequestException(`Requested release ${args?.versionId} is not compatible with Minecraft ${server.version} on ${server.software}.`);
        if (!wanted.downloadUrl || !/^https:\/\//i.test(wanted.downloadUrl)) throw new BadRequestException('The requested release has no trusted HTTPS download URL.');
        const verifiedGame = Array.isArray(wanted.gameVersions) ? wanted.gameVersions.includes(server.version) : true;
        const verifiedLoader = Array.isArray(wanted.loaders) ? wanted.loaders.includes(software) || (family === 'plugin' && wanted.loaders.some((l: string) => ['paper', 'purpur', 'spigot', 'bukkit'].includes(l))) : true;
        if (!verifiedGame || !verifiedLoader) throw new BadRequestException(`The requested release is not compatible with Minecraft ${server.version} on ${server.software}.`);
        return {
          summary: `Install ${type} "${project?.title ?? projectRef}" version ${wanted.versionNumber} (${wanted.filename}) from Modrinth for ${server.software} ${server.version}. Release compatibility verified.`,
          args: {
            provider: 'modrinth', projectId: String(project?.id ?? projectRef), versionId: String(wanted.id), type,
            filename: wanted.filename, title: project?.title ?? projectRef, versionNumber: wanted.versionNumber,
          },
        };
      }
      case 'uninstall_plugin': {
        const recordId = String(args?.recordId ?? '').trim();
        if (!recordId) throw new BadRequestException('recordId is required.');
        const type = args?.type === 'mod' ? 'mod' : 'plugin';
        const rec: any = type === 'mod'
          ? await prisma.installedMod.findFirst({ where: { id: recordId, serverId: server.id } })
          : await prisma.installedPlugin.findFirst({ where: { id: recordId, serverId: server.id } });
        if (!rec) throw new BadRequestException('Installed item not found on this server.');
        return { summary: `Uninstall ${type} "${rec.name}" (record ${recordId}).`, args: { recordId, type, name: rec.name } };
      }
      case 'write_plugin_config': {
        const path = this.safeConfigPath(args?.path, true);
        const content = String(args?.content ?? '');
        if (!content) throw new BadRequestException('Config content cannot be empty.');
        if (content.length > 50000) throw new BadRequestException('Config content is too large.');
        return { summary: `Write config file ${path} (${content.length} characters).`, args: { path, content } };
      }
      case 'write_server_file': {
        const path = this.safeServerPath(args?.path, true);
        if (args?.content === undefined || args?.content === null) throw new BadRequestException('File content is required.');
        const content = String(args.content);
        if (content.length > 200000) throw new BadRequestException('File content is too large (limit 200000 characters).');
        return { summary: `Write server file ${path} (${content.length} characters). Parent folders are created automatically.`, args: { path, content } };
      }
      case 'delete_server_file': {
        const path = this.safeServerPath(args?.path, true);
        if (path === '/') throw new BadRequestException('The server root cannot be deleted.');
        return { summary: `Delete server file or folder ${path}.`, args: { path } };
      }
      case 'start_server':
        return { summary: 'Start the server.', args: {} };
      case 'stop_server':
        return { summary: 'Stop the server.', args: {} };
      case 'restart_server':
        return { summary: 'Restart the server (writes pending settings first).', args: {} };
      case 'player_action': {
        const allowed = ['kick', 'ban', 'pardon', 'op', 'deop', 'whitelist_add', 'whitelist_remove'];
        const action = String(args?.action ?? '');
        if (!allowed.includes(action)) throw new BadRequestException(`Unsupported player action: ${action}`);
        const player = String(args?.player ?? '').trim();
        if (!/^[A-Za-z0-9_]{1,16}$/.test(player)) throw new BadRequestException('Enter a valid Minecraft player name.');
        return { summary: `Run player action "${action}" for ${player} (requires the server to be running).`, args: { action, player } };
      }
      case 'send_command': {
        const command = String(args?.command ?? '').trim();
        if (!command) throw new BadRequestException('Command cannot be empty.');
        if (command.length > 500) throw new BadRequestException('Command is too long.');
        return { summary: `Run Minecraft console command: /${command}`, args: { command } };
      }
      case 'create_backup': {
        const name = String(args?.name ?? '').trim().slice(0, 70) || `ai-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
        return { summary: `Create server backup "${name}".`, args: { name } };
      }
      case 'change_minecraft_version': {
        const targetSoftware = String(args?.software ?? server.software).toLowerCase();
        const targetVersion = String(args?.version ?? '').trim();
        const preview: any = await this.servers.previewSoftwareChange(server.id, { software: targetSoftware, version: targetVersion, javaVersion: args?.javaVersion, build: args?.build }, server.ownerId, true, 'owner');
        const warnings = preview.warnings?.length ? ` Warnings: ${preview.warnings.join(' ')}` : '';
        return {
          summary: `Change software from ${server.software} ${server.version} (Java ${server.javaVersion}) to ${preview.to.software} ${preview.to.version} (Java ${preview.to.javaVersion}).${warnings} A backup will be created before changes.`,
          args: { software: preview.to.software, version: preview.to.version, javaVersion: preview.to.javaVersion, build: preview.to.build ?? undefined, backup: args?.backup !== false },
        };
      }
      case 'change_java_version': {
        const target = String(args?.javaVersion ?? '').trim();
        const info: any = await this.servers.javaInfo(server.id, server.ownerId, true, 'owner');
        const runtime = info.runtimes.find((r: any) => r.id === target);
        if (!runtime) throw new BadRequestException(`Unsupported Java runtime: ${target}. Supported: ${info.runtimes.map((r: any) => r.id).join(', ')}.`);
        if (!runtime.compatible) throw new BadRequestException(`Java ${target} is not compatible with ${server.software} ${server.version}. Java ${runtime.requiredJava} or newer is required.`);
        return { summary: `Change Java runtime from Java ${server.javaVersion} to Java ${target} (${runtime.image}). The container will be recreated and server files preserved.`, args: { javaVersion: target } };
      }
      case 'reinstall_server': {
        const mode = String(args?.mode ?? '').toLowerCase();
        if (!['software', 'config', 'world', 'full'].includes(mode)) throw new BadRequestException('Reinstall mode must be software, config, world or full.');
        const effect = mode === 'full'
          ? 'Deletes world, config, software, plugins and mods; keeps backups and server identity.'
          : mode === 'world'
            ? 'Deletes world folders; keeps configuration, plugins/mods and backups.'
            : mode === 'config'
              ? 'Resets server configuration; keeps world, plugin/mod files and backups.'
              : 'Reinstalls server software files; keeps world, configuration, plugins/mods and backups.';
        return { summary: `Reinstall server (${mode}). ${effect} A backup will be created first.`, args: { mode, backup: args?.backup !== false } };
      }
      case 'set_connection_method': {
        const method = String(args?.method ?? '').toLowerCase();
        if (method !== 'direct' && method !== 'playit') throw new BadRequestException('Connection method must be direct or playit.');
        if (method === 'playit') {
          const count = await prisma.tunnel.count({ where: { serverId: server.id, status: { not: 'deleted' } } });
          if (count === 0) throw new BadRequestException('No Playit tunnel is associated with this server yet. Associate a tunnel first.');
        }
        return { summary: `Set connection method to ${method}.`, args: { method } };
      }
      case 'associate_playit_tunnel': {
        const hostname = String(args?.hostname ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
        if (!hostname || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(hostname) || hostname.includes('..')) throw new BadRequestException('Enter the public Playit hostname, for example survival.joinmc.link.');
        const port = Number(args?.port);
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new BadRequestException('Enter the public Playit port between 1 and 65535.');
        const argsOut: any = { hostname, port };
        if (args?.localPort !== undefined) {
          const lp = Number(args.localPort);
          if (!Number.isInteger(lp) || lp < 1 || lp > 65535) throw new BadRequestException('Invalid local port.');
          argsOut.localPort = lp;
        }
        if (args?.name) argsOut.name = String(args.name).slice(0, 80);
        return { summary: `Associate Playit tunnel ${hostname}:${port} with this server.`, args: argsOut };
      }
      default:
        throw new BadRequestException(`Unknown action: ${name}`);
    }
  }

  private async executeMutation(name: string, args: any, serverId: string, userId: string, admin: boolean, role: string): Promise<any> {
    const server = await prisma.server.findUnique({ where: { id: serverId } });
    if (!server) throw new NotFoundException('Server not found');
    switch (name) {
      case 'set_server_motd': {
        const settings: any = server.settings ?? {};
        const props = { ...(settings.properties ?? {}), motd: args.motd };
        return this.servers.updateSettings(serverId, { properties: props }, userId, admin, role);
      }
      case 'update_server_settings':
        return this.servers.updateSettings(serverId, args, userId, admin, role);
      case 'install_plugin':
        return this.marketplace.install(serverId, userId, admin, {
          provider: 'modrinth', projectId: args.projectId, versionId: args.versionId,
          type: args.type === 'mod' ? 'mod' : 'plugin', gameVersion: server.version, loader: server.software,
        });
      case 'uninstall_plugin':
        return this.marketplace.uninstall(serverId, args.type === 'mod' ? 'mod' : 'plugin', args.recordId, userId, admin);
      case 'write_plugin_config': {
        const path = this.safeConfigPath(args.path, true);
        if (!server.containerId) throw new BadRequestException('Server container is not created yet.');
        return this.agent.fileWrite(server.nodeId, serverId, path, String(args.content ?? ''));
      }
      case 'write_server_file': {
        const path = this.safeServerPath(args.path, true);
        if (!server.containerId) throw new BadRequestException('Server container is not created yet.');
        return this.agent.fileWrite(server.nodeId, serverId, path, String(args.content ?? ''));
      }
      case 'delete_server_file': {
        const path = this.safeServerPath(args.path, true);
        if (!server.containerId) throw new BadRequestException('Server container is not created yet.');
        return this.agent.fileDelete(server.nodeId, serverId, path);
      }
      case 'start_server':
        return this.servers.start(serverId, userId, admin, role);
      case 'stop_server':
        return this.servers.stop(serverId, userId, admin, role);
      case 'restart_server':
        return this.servers.restart(serverId, userId, admin, role);
      case 'player_action':
        return this.servers.playerAction(serverId, args.action, args.player, userId, admin, role);
      case 'send_command':
        return this.servers.sendCommand(serverId, args.command, userId, admin, role);
      case 'create_backup':
        return this.backups.create(serverId, userId, admin, args.name);
      case 'change_minecraft_version':
        return this.servers.changeSoftware(serverId, {
          software: args.software ?? server.software, version: args.version, javaVersion: args.javaVersion,
          build: args.build, confirm: true, backup: args.backup !== false,
        }, userId, admin, role);
      case 'change_java_version':
        return this.servers.changeJava(serverId, { javaVersion: args.javaVersion }, userId, admin, role);
      case 'reinstall_server':
        return this.servers.reinstall(serverId, userId, admin, role, {
          mode: args.mode, confirm: true, backup: args.backup !== false,
        });
      case 'set_connection_method':
        return this.tunnels.updateConnectionMethod(serverId, userId, admin, args.method);
      case 'associate_playit_tunnel':
        return this.tunnels.associate(serverId, userId, admin, args);
      default:
        throw new BadRequestException(`Unknown action: ${name}`);
    }
  }

  async approveAction(serverId: string, actionId: string, userId: string) {
    const { admin, role } = await this.access(serverId, userId);
    const action = await prisma.aiAction.findFirst({ where: { id: actionId, serverId, userId } });
    if (!action) throw new NotFoundException('Action not found');
    if (action.status !== 'pending') throw new BadRequestException(`This action is already ${action.status}.`);
    await prisma.aiAction.update({ where: { id: action.id }, data: { status: 'approved', decidedAt: new Date() } });
    try {
      const result = await this.executeMutation(action.toolName, action.toolArgs as any, serverId, userId, admin, role);
      const updated = await prisma.aiAction.update({
        where: { id: action.id },
        data: { status: 'completed', result: (result ?? {}) as any, completedAt: new Date(), error: null },
      });
      await prisma.auditLog.create({
        data: { userId, action: `ai.action.${action.toolName}`, resource: 'server', resourceId: serverId, metadata: { actionId: action.id, summary: action.summary } },
      }).catch(() => {});
      return { action: this.shapeAction(updated), ok: true };
    } catch (e: any) {
      const updated = await prisma.aiAction.update({
        where: { id: action.id },
        data: { status: 'failed', error: String(e?.message ?? e).slice(0, 1000), completedAt: new Date() },
      });
      return { action: this.shapeAction(updated), ok: false };
    }
  }

  async rejectAction(serverId: string, actionId: string, userId: string) {
    await this.access(serverId, userId);
    const action = await prisma.aiAction.findFirst({ where: { id: actionId, serverId, userId } });
    if (!action) throw new NotFoundException('Action not found');
    if (action.status !== 'pending') throw new BadRequestException(`This action is already ${action.status}.`);
    const updated = await prisma.aiAction.update({ where: { id: action.id }, data: { status: 'rejected', decidedAt: new Date(), completedAt: new Date() } });
    return { action: this.shapeAction(updated) };
  }

  private async createProposal(serverId: string, userId: string, conversationId: string, toolName: string, args: any, summary: string) {
    return prisma.aiAction.create({
      data: { serverId, userId, conversationId, toolName, toolArgs: args as any, summary, status: 'pending' },
    });
  }

  private providerError(status: number, body: string, key: string) {
    return new Error(`AI provider request failed (${status}): ${this.redact(body || 'no response body', key)}`);
  }

  private async planOpenAi(cfg: ServerAiConfig, messages: any[], tools: any[], signal?: AbortSignal): Promise<any> {
    const url = this.endpoint(cfg, '/chat/completions');
    const body: any = {
      model: cfg.model, messages, tools, tool_choice: 'auto', stream: false,
      ...(cfg.params.temperature !== undefined ? { temperature: cfg.params.temperature } : {}),
      ...(cfg.params.maxTokens !== undefined ? { max_tokens: cfg.params.maxTokens } : {}),
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
      signal,
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) throw this.providerError(res.status, text, cfg.apiKey);
    try {
      const data = JSON.parse(text);
      if (data?.error) throw new Error(`AI provider error: ${this.redact(data.error.message ?? String(data.error), cfg.apiKey)}`);
      return data?.choices?.[0]?.message ?? { content: '' };
    } catch (e: any) {
      if (e?.message?.startsWith('AI provider')) throw e;
      throw new Error(`AI provider returned invalid JSON: ${this.redact(text, cfg.apiKey)}`);
    }
  }

  private async streamOpenAi(cfg: ServerAiConfig, messages: any[], onText: (t: string) => void, signal?: AbortSignal): Promise<void> {
    const url = this.endpoint(cfg, '/chat/completions');
    const body: any = {
      model: cfg.model, messages, stream: true,
      ...(cfg.params.temperature !== undefined ? { temperature: cfg.params.temperature } : {}),
      ...(cfg.params.maxTokens !== undefined ? { max_tokens: cfg.params.maxTokens } : {}),
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw this.providerError(res.status, text, cfg.apiKey);
    }
    const ctype = res.headers.get('content-type') || '';
    if (ctype.includes('application/json')) {
      const data: any = await res.json();
      if (data?.error) throw new Error(`AI provider error: ${this.redact(data.error.message ?? String(data.error), cfg.apiKey)}`);
      const text = data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.delta?.content ?? '';
      if (text) onText(String(text));
      return;
    }
    if (!res.body) throw new Error('AI provider returned an empty response body');
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      if (signal?.aborted) {
        try { await reader.cancel(); } catch {}
        const err = new Error('Generation stopped'); (err as any).name = 'AbortError'; throw err;
      }
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const json = JSON.parse(payload);
          if (json?.error) throw new Error(`AI provider error: ${this.redact(json.error.message ?? String(json.error), cfg.apiKey)}`);
          const delta = json?.choices?.[0]?.delta?.content ?? json?.choices?.[0]?.message?.content ?? json?.choices?.[0]?.text;
          if (typeof delta === 'string' && delta) onText(delta);
        } catch (e: any) {
          if (e?.message?.startsWith('AI provider')) throw e;
        }
      }
    }
  }

  private geminiSchema(schema: any): any {
    if (!schema || typeof schema !== 'object') return schema;
    if (Array.isArray(schema)) return schema.map((s) => this.geminiSchema(s));
    const out: any = {};
    for (const [k, v] of Object.entries(schema)) {
      if (k === 'additionalProperties' || k === '$schema' || k === 'default') continue;
      if (k === 'type' && typeof v === 'string') out.type = v.toUpperCase();
      else if (k === 'properties' && v && typeof v === 'object') {
        out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, this.geminiSchema(pv)]));
      } else if (k === 'items') out.items = this.geminiSchema(v);
      else if (k === 'anyOf' || k === 'oneOf') out[k] = this.geminiSchema(v);
      else out[k] = v;
    }
    return out;
  }

  private geminiTools(tools: any[]): any[] {
    return [{
      functionDeclarations: tools.map((t) => ({
        name: t.function.name,
        description: t.function.description,
        parameters: this.geminiSchema(t.function.parameters ?? { type: 'object', properties: {} }),
      })),
    }];
  }

  // Gemini function-calling step: returns the model parts (text and/or functionCall).
  private async planGemini(cfg: ServerAiConfig, system: string, contents: any[], tools: any[], signal?: AbortSignal): Promise<any[]> {
    const base = (cfg.baseUrl || this.defaultBaseUrl('gemini')).replace(/\/$/, '');
    const body: any = {
      system_instruction: { parts: [{ text: system }] },
      contents,
      tools: this.geminiTools(tools),
      toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
      ...(cfg.params.temperature !== undefined || cfg.params.maxTokens !== undefined ? {
        generationConfig: {
          ...(cfg.params.temperature !== undefined ? { temperature: cfg.params.temperature } : {}),
          ...(cfg.params.maxTokens !== undefined ? { maxOutputTokens: cfg.params.maxTokens } : {}),
        },
      } : {}),
    };
    const res = await fetch(`${base}/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) throw this.providerError(res.status, text, cfg.apiKey);
    let data: any;
    try { data = JSON.parse(text); } catch { throw new Error(`Gemini returned invalid JSON: ${this.redact(text, cfg.apiKey)}`); }
    if (data?.error) throw new Error(`AI provider error: ${this.redact(data.error.message ?? String(data.error), cfg.apiKey)}`);
    const parts = data?.candidates?.[0]?.content?.parts;
    return Array.isArray(parts) ? parts : [];
  }

  private async streamGemini(cfg: ServerAiConfig, system: string, history: { role: string; content: string }[], userMessage: string, onText: (t: string) => void, signal?: AbortSignal): Promise<void> {
    const contents = [
      ...history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      { role: 'user', parts: [{ text: userMessage }] },
    ];
    await this.streamGeminiContents(cfg, system, contents, onText, signal);
  }

  private async streamGeminiContents(cfg: ServerAiConfig, system: string, contents: any[], onText: (t: string) => void, signal?: AbortSignal): Promise<void> {
    const base = (cfg.baseUrl || this.defaultBaseUrl('gemini')).replace(/\/$/, '');
    const body: any = {
      system_instruction: { parts: [{ text: system }] },
      contents,
      ...(cfg.params.temperature !== undefined || cfg.params.maxTokens !== undefined ? {
        generationConfig: {
          ...(cfg.params.temperature !== undefined ? { temperature: cfg.params.temperature } : {}),
          ...(cfg.params.maxTokens !== undefined ? { maxOutputTokens: cfg.params.maxTokens } : {}),
        },
      } : {}),
    };
    const res = await fetch(`${base}/models/${encodeURIComponent(cfg.model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw this.providerError(res.status, text, cfg.apiKey);
    }
    const ctype = res.headers.get('content-type') || '';
    const emitJson = (json: any) => {
      if (json?.error) throw new Error(`AI provider error: ${this.redact(json.error.message ?? String(json.error), cfg.apiKey)}`);
      const text = json?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
      if (text) onText(text);
    };
    if (ctype.includes('application/json') || !res.body) {
      const text = await res.text();
      try {
        const data = JSON.parse(text);
        if (Array.isArray(data)) data.forEach(emitJson); else emitJson(data);
      } catch {
        throw new Error(`Gemini returned an invalid response: ${this.redact(text, cfg.apiKey)}`);
      }
      return;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      if (signal?.aborted) {
        try { await reader.cancel(); } catch {}
        const err = new Error('Generation stopped'); (err as any).name = 'AbortError'; throw err;
      }
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload) continue;
        try { emitJson(JSON.parse(payload)); } catch (e: any) {
          if (e?.message?.startsWith('AI provider')) throw e;
        }
      }
    }
  }

  async streamChat(
    serverId: string,
    userId: string,
    messageInput: string,
    options: { conversationId?: string; provider?: string; model?: string; baseUrl?: string; apiKey?: string },
    send: SseSend,
    signal?: AbortSignal,
  ): Promise<void> {
    const message = String(messageInput ?? '').trim();
    if (!message) { send({ type: 'error', error: 'Message required' }); return; }
    if (message.length > 4000) { send({ type: 'error', error: 'Message is too long' }); return; }
    let server: any;
    let admin = false;
    try {
      const loaded = await this.access(serverId, userId);
      server = loaded.server;
      admin = loaded.admin;
      const role = loaded.role;
      let conversation = options.conversationId
        ? await prisma.aiConversation.findFirst({ where: { id: options.conversationId, serverId, userId } })
        : null;
      if (options.conversationId && !conversation) throw new NotFoundException('Conversation not found');
      if (!conversation) {
        conversation = await prisma.aiConversation.create({
          data: { serverId, userId, title: message.slice(0, 60) || 'New conversation' },
        });
      }
      const conversationId = conversation.id;
      send({ type: 'conversation', conversationId, title: conversation.title });
      const userRow = await prisma.aiMessage.create({ data: { conversationId, role: 'user', content: message } });
      send({ type: 'user_message', id: userRow.id });

      const historyRows = await prisma.aiMessage.findMany({
        where: { conversationId, id: { not: userRow.id }, role: { in: ['user', 'assistant'] } },
        orderBy: { createdAt: 'desc' }, take: 20,
      });
      const history = historyRows.reverse().map((m) => ({ role: m.role, content: m.content }));

      const cfg = await this.resolveChatConfig(userId, serverId, options);
      const context = await this.contextFor(server);
      const system = [
        `You are the SILENTPANEL assistant for the Minecraft server "${server.name}".`,
        'Answer briefly and practically. The current server context is below.',
        'Read-only tools run automatically. Any change tool creates a pending action that the server owner must approve in the panel. Never say an action happened unless a tool result confirms it or shows an operation id.',
        'Use the provided tools for management. Never ask for host shell access and never claim you changed files outside the panel tools.',
        'You have full server management through the panel tools: read/list/write/delete files anywhere in the server data folder, search Modrinth, install and uninstall plugins/mods, change Minecraft version/software, change Java, reinstall or reset the server, start/stop/restart, edit settings and send console commands. Use them instead of saying you cannot.',
        'For plugin installs, use Modrinth only and check compatibility before proposing. Use search_modrinth to find a plugin, then install_plugin, then read/write its config files.',
        'For full setups such as an economy server: search and install the needed plugins (for example EssentialsX, Vault, LuckPerms, an economy plugin), write their configs with write_server_file, then restart the server. Work step by step and show the proposed changes and warnings to the user.',
        'If the user asks to configure a plugin, read its config file first when possible and propose a specific change.',
        context,
      ].join('\n');

      let fullText = '';
      const actionIds: string[] = [];
      const emitText = (text: string) => {
        if (!text) return;
        fullText += text;
        send({ type: 'text', text });
      };

      try {
        if (cfg.safetyMode === 'tools' && cfg.provider === 'gemini') {
          const contents: any[] = [
            ...history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
            { role: 'user', parts: [{ text: message }] },
          ];
          const tools = this.toolDefs();
          for (let step = 0; step < 12; step += 1) {
            const parts = await this.planGemini(cfg, system, contents, tools, signal);
            const calls = parts.filter((p: any) => p?.functionCall);
            if (!calls.length) break;
            const modelParts = parts.filter((p: any) => p?.functionCall || (typeof p?.text === 'string' && p.text));
            contents.push({ role: 'model', parts: modelParts });
            const responses: any[] = [];
            for (const part of calls) {
              const name = String(part.functionCall?.name ?? '');
              let args: any = part.functionCall?.args ?? {};
              if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
              send({ type: 'tool_started', tool: name, args });
              let response: any;
              if (READ_TOOLS.has(name)) {
                try {
                  response = await this.readTool(name, args, server);
                  send({ type: 'tool_result', tool: name, ok: true });
                } catch (e: any) {
                  response = { error: e?.message ?? String(e) };
                  send({ type: 'tool_result', tool: name, ok: false, error: String(e?.message ?? e) });
                }
              } else if (MUTATING_TOOLS.has(name)) {
                try {
                  const proposal = await this.propose(name, args, server);
                  const action = await this.createProposal(serverId, userId, conversationId, name, proposal.args, proposal.summary);
                  actionIds.push(action.id);
                  send({ type: 'action', action: this.shapeAction(action) });
                  response = { status: 'pending_approval', actionId: action.id, summary: proposal.summary, note: 'The owner must approve this action in the panel before it runs.' };
                } catch (e: any) {
                  response = { error: e?.message ?? String(e) };
                  send({ type: 'tool_result', tool: name, ok: false, error: String(e?.message ?? e) });
                }
              } else {
                response = { error: `Unknown tool ${name}` };
              }
              responses.push({ functionResponse: { name, response: response && typeof response === 'object' ? response : { result: response } } });
            }
            contents.push({ role: 'user', parts: responses });
          }
          await this.streamGeminiContents(cfg, system, contents, emitText, signal);
        } else if (cfg.safetyMode === 'tools') {
          const messages: any[] = [{ role: 'system', content: system }, ...history, { role: 'user', content: message }];
          const tools = this.toolDefs();
          const proposedByCall = new Map<string, string>();
          for (let step = 0; step < 12; step += 1) {
            const planned = await this.planOpenAi(cfg, messages, tools, signal);
            if (Array.isArray(planned?.tool_calls) && planned.tool_calls.length) {
              messages.push({ role: 'assistant', content: planned.content ?? '', tool_calls: planned.tool_calls });
              for (const tc of planned.tool_calls) {
                const name = String(tc?.function?.name ?? '');
                let args: any = {};
                try { args = JSON.parse(tc?.function?.arguments || '{}'); } catch { args = {}; }
                send({ type: 'tool_started', tool: name, args });
                if (READ_TOOLS.has(name)) {
                  try {
                    const result = await this.readTool(name, args, server);
                    const content = JSON.stringify(result);
                    messages.push({ role: 'tool', tool_call_id: tc.id, content: content.slice(0, 20000) });
                    send({ type: 'tool_result', tool: name, ok: true });
                  } catch (e: any) {
                    messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify({ error: e?.message ?? String(e) }) });
                    send({ type: 'tool_result', tool: name, ok: false, error: String(e?.message ?? e) });
                  }
                } else if (MUTATING_TOOLS.has(name)) {
                  try {
                    const proposal = await this.propose(name, args, server);
                    const action = await this.createProposal(serverId, userId, conversationId, name, proposal.args, proposal.summary);
                    actionIds.push(action.id);
                    proposedByCall.set(tc.id, action.id);
                    send({ type: 'action', action: this.shapeAction(action) });
                    messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify({ status: 'pending_approval', actionId: action.id, summary: proposal.summary, note: 'The owner must approve this action in the panel before it runs.' }) });
                  } catch (e: any) {
                    messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify({ error: e?.message ?? String(e) }) });
                    send({ type: 'tool_result', tool: name, ok: false, error: String(e?.message ?? e) });
                  }
                } else {
                  messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify({ error: `Unknown tool ${name}` }) });
                }
              }
              // Remove assistant tool_calls that cannot be paired with tool_call results? all paired above.
              continue;
            }
            break;
          }
          await this.streamOpenAi(cfg, messages, emitText, signal);
        } else if (cfg.provider === 'gemini') {
          await this.streamGemini(cfg, system, history, message, emitText, signal);
        } else {
          const messages: any[] = [{ role: 'system', content: system }, ...history, { role: 'user', content: message }];
          await this.streamOpenAi(cfg, messages, emitText, signal);
        }
      } catch (e: any) {
        if (e?.name === 'AbortError' || signal?.aborted) {
          if (!fullText) fullText = '(stopped)';
          const saved = await prisma.aiMessage.create({ data: { conversationId, role: 'assistant', content: fullText, metadata: { stopped: true, actions: actionIds } } }).catch(() => null);
          await prisma.aiConversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }).catch(() => {});
          send({ type: 'done', conversationId, messageId: saved?.id ?? null, stopped: true, actions: actionIds });
          return;
        }
        const msg = String(e?.message ?? 'AI request failed');
        const saved = await prisma.aiMessage.create({
          data: { conversationId, role: 'assistant', content: fullText, metadata: { error: msg, actions: actionIds } },
        }).catch(() => null);
        await prisma.aiConversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }).catch(() => {});
        send({ type: 'error', error: msg, conversationId, messageId: saved?.id ?? null });
        return;
      }

      const saved = await prisma.aiMessage.create({
        data: { conversationId, role: 'assistant', content: fullText || (actionIds.length ? 'I proposed actions for your approval. Review them in the chat.' : ''), metadata: { actions: actionIds } },
      });
      if (actionIds.length && !fullText) {
        // Nothing to stream; still inform the client that the turn ended.
      }
      await prisma.aiConversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date(), ...(history.length === 0 ? { title: message.slice(0, 60) || 'New conversation' } : {}) },
      }).catch(() => {});
      send({ type: 'done', conversationId, messageId: saved.id, actions: actionIds });
      return;
    } catch (e: any) {
      send({ type: 'error', error: String(e?.message ?? e) });
      return;
    }
  }
}
