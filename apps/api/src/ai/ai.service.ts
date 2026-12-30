import { Injectable, ServiceUnavailableException, BadRequestException } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { IntegrationsService } from '../integrations/integrations.service';
import { encryptSecret } from '../integrations/integrations.service';
import { prisma } from '../prisma';
import { ServersService } from '../servers/servers.service';
import { MarketplaceService } from '../marketplace/marketplace.service';
import { TunnelsService } from '../tunnels/tunnels.service';
import { AgentClientService } from '../agent/agent-client.service';

type AiConfig = { provider: string; model: string; baseUrl: string };

@Injectable()
export class AiService {
  constructor(private readonly settings: SettingsService, private readonly integrations: IntegrationsService, private readonly servers: ServersService, private readonly marketplace: MarketplaceService, private readonly tunnels: TunnelsService, private readonly agent: AgentClientService) {}

  private async config(): Promise<AiConfig> {
    const stored = await this.settings.get<any>('ai', {});
    const envProvider = process.env.AI_PROVIDER;
    const provider = (envProvider || stored?.provider || 'openai').toLowerCase();
    const model = process.env.AI_MODEL || stored?.model || this.defaultModel(provider);
    const baseUrl = stored?.baseUrl || '';
    return { provider, model, baseUrl };
  }

  private defaultModel(provider: string) {
    switch (provider) {
      case 'gemini': return 'gemini-2.0-flash';
      case 'openrouter': return 'openai/gpt-4o-mini';
      case 'ollama': return 'llama3.1';
      default: return 'gpt-4o-mini';
    }
  }

  private apiKey(provider: string): string | null {
    switch (provider) {
      case 'gemini': return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || null;
      case 'openrouter': return process.env.OPENROUTER_API_KEY || null;
      case 'ollama': return 'local';
      default: return process.env.OPENAI_API_KEY || null;
    }
  }

  async status() {
    const cfg = await this.config();
    const key = this.apiKey(cfg.provider);
    return {
      configured: Boolean(key),
      provider: cfg.provider,
      model: cfg.model,
      baseUrl: cfg.baseUrl || this.defaultBaseUrl(cfg.provider),
      envKeyName: this.envKeyName(cfg.provider),
      supportedProviders: ['openai', 'openai-compatible', 'gemini', 'openrouter', 'ollama'],
    };
  }

  private envKeyName(provider: string) {
    if (provider === 'gemini') return 'GEMINI_API_KEY';
    if (provider === 'openrouter') return 'OPENROUTER_API_KEY';
    if (provider === 'ollama') return '(none)';
    return 'OPENAI_API_KEY';
  }

  defaultBaseUrl(provider: string) {
    if (provider === 'gemini') return 'https://generativelanguage.googleapis.com/v1beta';
    if (provider === 'openrouter') return 'https://openrouter.ai/api/v1';
    if (provider === 'ollama') return 'http://127.0.0.1:11434/v1';
    return 'https://api.openai.com/v1';
  }

  async contextFor(serverId?: string, userId?: string) {
    if (!serverId) return '';
    const user = userId ? await prisma.user.findUnique({ where: { id: userId }, select: { role: { select: { name: true } } } }) : null;
    const admin = user?.role.name === 'owner' || user?.role.name === 'administrator';
    const server = await prisma.server.findUnique({
      where: { id: serverId },
      include: { node: { select: { name: true, status: true } }, allocations: true, _count: { select: { backups: true, installedPlugins: true, installedMods: true } } },
    });
    if (!server) return '';
    if (!admin && server.ownerId !== userId) return '';
    const metrics = await prisma.serverMetric.findFirst({ where: { serverId }, orderBy: { recordedAt: 'desc' } });
    return [
      `Server: ${server.name} (id ${server.id})`,
      `Software: ${server.software} ${server.version}, Java ${server.javaVersion}`,
      `State: ${server.state}${server.suspended ? ' (suspended)' : ''}`,
      `Limits: ${server.memoryMb} MB RAM, ${server.cpuLimit} CPU cores, ${server.diskMb} MB disk`,
      `Node: ${server.node.name} (${server.node.status})`,
      `Primary port: ${server.allocations.find((a) => a.id === server.primaryAllocationId)?.port ?? 'none'}`,
      `Backups: ${server._count.backups}, plugins: ${server._count.installedPlugins}, mods: ${server._count.installedMods}`,
      metrics ? `Latest usage: CPU ${metrics.cpuPercent.toFixed(1)}%, RAM ${metrics.memoryUsedMb}/${metrics.memoryLimitMb} MB` : 'No metrics recorded yet',
    ].join('\n');
  }

  async getUserConfig(userId: string): Promise<{ configured: boolean; provider?: string; model?: string; baseUrl?: string; safetyMode?: string }> {
    if (!userId) return { configured: false };
    const rec = await this.integrations.get(userId, 'ai');
    if (!rec?.encryptedData) return { configured: false };
    try {
      const cfg = JSON.parse(rec.encryptedData);
      return { configured: Boolean(cfg?.apiKey), provider: cfg?.provider, model: cfg?.model, baseUrl: cfg?.baseUrl, safetyMode: cfg?.safetyMode };
    } catch {
      return { configured: false };
    }
  }

  async saveUserConfig(userId: string, dto: { provider?: string; model?: string; baseUrl?: string; apiKey?: string; safetyMode?: string }) {
    if (!userId) throw new BadRequestException('Login required');
    const existing = await this.getUserConfig(userId);
    const prev = await this.integrations.get(userId, 'ai');
    let prevCfg: any = {};
    if (prev?.encryptedData) { try { prevCfg = JSON.parse(prev.encryptedData); } catch {} }
    const cfg = {
      provider: (dto.provider || prevCfg.provider || 'openai').toLowerCase(),
      model: dto.model || prevCfg.model || this.defaultModel((dto.provider || prevCfg.provider || 'openai').toLowerCase()),
      baseUrl: dto.baseUrl ?? prevCfg.baseUrl ?? '',
      apiKey: dto.apiKey || prevCfg.apiKey || '',
      safetyMode: dto.safetyMode || prevCfg.safetyMode || 'read-only',
    };
    if (!cfg.apiKey) throw new BadRequestException('API key is required');
    await this.integrations.save(userId, 'ai', JSON.stringify(cfg));
    return { configured: true, provider: cfg.provider, model: cfg.model, baseUrl: cfg.baseUrl, safetyMode: cfg.safetyMode };
  }

  async removeUserConfig(userId: string) {
    await this.integrations.remove(userId, 'ai');
    return { configured: false };
  }

  async resolveConfig(userId: string | undefined, override?: { provider?: string; model?: string; baseUrl?: string; apiKey?: string }) {
    const baseCfg = await this.config();
    let userCfg: any = { configured: false };
    if (userId) {
      const rec = await this.integrations.get(userId, 'ai');
      if (rec?.encryptedData) { try { userCfg = { configured: true, ...JSON.parse(rec.encryptedData) }; } catch {} }
    }
    const cfg: AiConfig = {
      provider: (override?.provider || userCfg.provider || baseCfg.provider).toLowerCase(),
      model: override?.model || userCfg.model || baseCfg.model,
      baseUrl: override?.baseUrl || userCfg.baseUrl || baseCfg.baseUrl,
    };
    const key = override?.apiKey || userCfg.apiKey || this.apiKey(cfg.provider);
    if (!key) throw new ServiceUnavailableException(`AI is not configured. Provide an API key or set ${this.envKeyName(cfg.provider)} on the API server (provider: ${cfg.provider}).`);
    return { cfg, key };
  }

  async isAdminUser(userId: string): Promise<boolean> {
    if (!userId) return false;
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: { select: { name: true } } } });
    const name = u?.role?.name;
    return name === 'owner' || name === 'administrator';
  }

  async safetyMode(userId: string): Promise<string> {
    const cfg = await this.getUserConfig(userId);
    return cfg.safetyMode || 'read-only';
  }

  private tools() {
    return [
      { type: 'function', function: { name: 'list_installed_plugins', description: 'List installed plugins and mods for the server', parameters: { type: 'object', properties: {}, required: [] } } },
      { type: 'function', function: { name: 'install_plugin', description: 'Install a plugin or mod from the marketplace (modrinth)', parameters: { type: 'object', properties: { projectId: { type: 'string' }, versionId: { type: 'string' }, type: { type: 'string', enum: ['plugin', 'mod'] } }, required: ['projectId'] } } },
      { type: 'function', function: { name: 'uninstall_plugin', description: 'Uninstall an installed plugin or mod by record id', parameters: { type: 'object', properties: { recordId: { type: 'string' }, type: { type: 'string', enum: ['plugin', 'mod'] } }, required: ['recordId'] } } },
      { type: 'function', function: { name: 'player_action', description: 'Perform a player action: op, deop, kick, ban, pardon', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['op', 'deop', 'kick', 'ban', 'pardon'] }, player: { type: 'string' } }, required: ['action', 'player'] } } },
      { type: 'function', function: { name: 'send_command', description: 'Send a console command to the server', parameters: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] } } },
      { type: 'function', function: { name: 'update_server_settings', description: 'Update server settings: name, startup command, join address, description, java flags, auto restart, or game properties (motd, maxPlayers, difficulty, gamemode, viewDistance, onlineMode, pvp, hardcore, whitelist, simulationDistance, levelName, levelSeed, allowNether, spawnProtection)', parameters: { type: 'object', properties: { name: { type: 'string' }, startupCmd: { type: 'string' }, joinAddress: { type: 'string' }, description: { type: 'string' }, javaFlags: { type: 'string' }, autoRestart: { type: 'boolean' }, properties: { type: 'object' } }, required: [] } } },
      { type: 'function', function: { name: 'get_network_info', description: 'Get server network info: join address, connection method (direct/playit), tunnels, agent status', parameters: { type: 'object', properties: {}, required: [] } } },
      { type: 'function', function: { name: 'set_connection_method', description: 'Set server connection method to direct or playit', parameters: { type: 'object', properties: { method: { type: 'string', enum: ['direct', 'playit'] } }, required: ['method'] } } },
      { type: 'function', function: { name: 'associate_playit_tunnel', description: 'Associate a Playit.gg tunnel with the server using its public hostname and port', parameters: { type: 'object', properties: { hostname: { type: 'string' }, port: { type: 'number' }, localPort: { type: 'number' }, edition: { type: 'string' }, protocol: { type: 'string' }, name: { type: 'string' } }, required: ['hostname', 'port'] } } },
      { type: 'function', function: { name: 'search_modrinth', description: 'Search Modrinth for plugins or mods compatible with this server', parameters: { type: 'object', properties: { query: { type: 'string' }, type: { type: 'string', enum: ['plugin', 'mod'] } }, required: ['query'] } } },
      { type: 'function', function: { name: 'list_server_files', description: 'List files and folders inside the server data folder', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: [] } } },
      { type: 'function', function: { name: 'read_server_file', description: 'Read any file inside the server data folder', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } },
      { type: 'function', function: { name: 'write_server_file', description: 'Write or create any file inside the server data folder', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } } },
      { type: 'function', function: { name: 'delete_server_file', description: 'Delete a file or folder inside the server data folder', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } },
      { type: 'function', function: { name: 'start_server', description: 'Start the server', parameters: { type: 'object', properties: {}, required: [] } } },
      { type: 'function', function: { name: 'stop_server', description: 'Stop the server', parameters: { type: 'object', properties: {}, required: [] } } },
      { type: 'function', function: { name: 'restart_server', description: 'Restart the server', parameters: { type: 'object', properties: {}, required: [] } } },
    ];
  }

  private async executeTool(name: string, args: any, serverId: string, userId: string): Promise<string> {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: { select: { name: true } } } });
    const role = u?.role?.name ?? 'customer';
    const isAdmin = role === 'owner' || role === 'administrator';
    try {
      switch (name) {
        case 'list_installed_plugins': {
          const plugins = await this.marketplace.installedPlugins(serverId, userId, isAdmin);
          const mods = await this.marketplace.installedMods(serverId, userId, isAdmin);
          return JSON.stringify({ plugins, mods });
        }
        case 'install_plugin': {
          const body: any = { provider: 'modrinth', projectId: args.projectId, versionId: args.versionId, type: args.type || 'plugin' };
          const res = await this.marketplace.install(serverId, userId, isAdmin, body);
          return JSON.stringify(res);
        }
        case 'uninstall_plugin': {
          const type = args.type === 'mod' ? 'mod' : 'plugin';
          const res = await this.marketplace.uninstall(serverId, type, args.recordId, userId, isAdmin);
          return JSON.stringify(res);
        }
        case 'player_action': {
          const res = await this.servers.playerAction(serverId, args.action, args.player, userId, isAdmin, role);
          return JSON.stringify(res);
        }
        case 'send_command': {
          const res = await this.servers.sendCommand(serverId, args.command, userId, isAdmin, role);
          return JSON.stringify(res);
        }
        case 'update_server_settings': {
          const data: any = {};
          if (args.name !== undefined) data.name = args.name;
          if (args.startupCmd !== undefined) data.startupCmd = args.startupCmd;
          if (args.joinAddress !== undefined) data.joinAddress = args.joinAddress;
          if (args.description !== undefined) data.description = args.description;
          if (args.javaFlags !== undefined) data.javaFlags = args.javaFlags;
          if (args.autoRestart !== undefined) data.autoRestart = args.autoRestart;
          if (args.properties && typeof args.properties === 'object') data.properties = args.properties;
          const res = await this.servers.updateSettings(serverId, data, userId, isAdmin, role);
          return JSON.stringify(res);
        }
        case 'get_network_info': {
          const res = await this.tunnels.network(serverId, userId, isAdmin);
          return JSON.stringify(res);
        }
        case 'set_connection_method': {
          const res = await this.tunnels.updateConnectionMethod(serverId, userId, isAdmin, String(args.method));
          return JSON.stringify(res);
        }
        case 'associate_playit_tunnel': {
          const dto: any = { hostname: args.hostname, port: args.port };
          if (args.localPort !== undefined) dto.localPort = args.localPort;
          if (args.edition !== undefined) dto.edition = args.edition;
          if (args.protocol !== undefined) dto.protocol = args.protocol;
          if (args.name !== undefined) dto.name = args.name;
          const res = await this.tunnels.associate(serverId, userId, isAdmin, dto);
          return JSON.stringify(res);
        }
        case 'search_modrinth': {
          const s = await this.servers.get(serverId, userId, isAdmin, role);
          const software = String(s.software).toLowerCase();
          const family = ['fabric', 'forge', 'neoforge'].includes(software) ? 'mod' : ['paper', 'purpur', 'spigot'].includes(software) ? 'plugin' : 'none';
          const type = args.type === 'mod' ? 'mod' : args.type === 'plugin' ? 'plugin' : family;
          if (type === 'none') return JSON.stringify({ error: `${software} does not support plugins or mods.` });
          const results: any[] = await this.marketplace.search('modrinth', { query: String(args.query ?? ''), gameVersion: s.version, loader: software, type, limit: 10 });
          return JSON.stringify({ type, results: results.map((p: any) => ({ projectId: p.id, slug: p.slug, title: p.title, description: String(p.description ?? '').slice(0, 180), downloads: p.downloads })) });
        }
        case 'list_server_files': {
          const s = await this.servers.get(serverId, userId, isAdmin, role);
          if (!s.containerId) return JSON.stringify({ error: 'Server container is not created yet.' });
          const path = this.safeAiPath(args.path ?? '/' , false);
          const entries = await this.agent.fileList(s.nodeId, serverId, path);
          return JSON.stringify({ path, entries: Array.isArray(entries) ? entries.slice(0, 200) : [] });
        }
        case 'read_server_file': {
          const s = await this.servers.get(serverId, userId, isAdmin, role);
          if (!s.containerId) return JSON.stringify({ error: 'Server container is not created yet.' });
          const path = this.safeAiPath(args.path, false);
          const res: any = await this.agent.fileRead(s.nodeId, serverId, path);
          return JSON.stringify({ path, content: String(res?.content ?? '').slice(0, 24000) });
        }
        case 'write_server_file': {
          const s = await this.servers.get(serverId, userId, isAdmin, role);
          if (!s.containerId) return JSON.stringify({ error: 'Server container is not created yet.' });
          const path = this.safeAiPath(args.path, true);
          const content = String(args.content ?? '');
          if (content.length > 200000) return JSON.stringify({ error: 'Content is too large.' });
          await this.agent.fileWrite(s.nodeId, serverId, path, content);
          return JSON.stringify({ ok: true, path, bytes: content.length });
        }
        case 'delete_server_file': {
          const s = await this.servers.get(serverId, userId, isAdmin, role);
          if (!s.containerId) return JSON.stringify({ error: 'Server container is not created yet.' });
          const path = this.safeAiPath(args.path, true);
          await this.agent.fileDelete(s.nodeId, serverId, path);
          return JSON.stringify({ ok: true, path });
        }
        case 'start_server': {
          const res = await this.servers.start(serverId, userId, isAdmin, role);
          return JSON.stringify({ ok: true, state: (res as any)?.state ?? 'starting' });
        }
        case 'stop_server': {
          const res = await this.servers.stop(serverId, userId, isAdmin, role);
          return JSON.stringify({ ok: true, state: (res as any)?.state ?? 'stopping' });
        }
        case 'restart_server': {
          const res = await this.servers.restart(serverId, userId, isAdmin, role);
          return JSON.stringify({ ok: true, state: (res as any)?.state ?? 'starting' });
        }
        default:
          return JSON.stringify({ error: `Unknown tool ${name}` });
      }
    } catch (e: any) {
      return JSON.stringify({ error: e?.message ?? String(e) });
    }
  }

  private safeAiPath(pathInput: unknown, write: boolean): string {
    let p = String(pathInput ?? '/').trim() || '/';
    if (!p.startsWith('/')) p = `/${p}`;
    if (p.includes('..') || p.length > 240 || !/^[A-Za-z0-9._/~-]+$/.test(p)) throw new BadRequestException('Invalid path.');
    p = p.replace(/\/+$/, '') || '/';
    if (p === '/' && write) throw new BadRequestException('Cannot write the server root.');
    if (p === '/.silentpanel-backups' || p.startsWith('/.silentpanel-backups/') || p === '/.silentpanel-uploads' || p.startsWith('/.silentpanel-uploads/')) {
      throw new BadRequestException('Backup and upload folders are protected.');
    }
    return p;
  }

  private openAiBase(cfg: any) {
    return (cfg.provider === 'openai' || cfg.provider === 'openai-compatible' ? (cfg.baseUrl || this.defaultBaseUrl('openai')) : this.defaultBaseUrl(cfg.provider)).replace(/\/$/, '');
  }

  private async runToolLoopOpenAI(cfg: any, key: string, system: string, message: string, serverId: string | undefined, userId: string | undefined, canWrite: boolean): Promise<{ reply: string; provider: string; model: string }> {
    const base = this.openAiBase(cfg);
    const messages: any[] = [
      { role: 'system', content: system },
      { role: 'user', content: message.trim() },
    ];
    const tools = this.tools();
    let finalText = '';
    for (let i = 0; i < 6; i++) {
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: cfg.model, messages, tools, tool_choice: 'auto' }),
      });
      if (!res.ok) throw new BadRequestException(`AI request failed (${res.status})`);
      const data: any = await res.json();
      const choice = data?.choices?.[0];
      const msg = choice?.message;
      if (msg?.tool_calls?.length) {
        messages.push(msg);
        for (const tc of msg.tool_calls) {
          let args: any = {};
          try { args = JSON.parse(tc.function?.arguments || '{}'); } catch {}
          const result = (canWrite && serverId && userId)
            ? await this.executeTool(tc.function.name, args, serverId, userId)
            : JSON.stringify({ error: 'Tool execution disabled (safety mode read-only or no server).' });
          messages.push({ role: 'tool', tool_call_id: tc.id, content: result });
        }
        continue;
      }
      finalText = msg?.content ?? '';
      break;
    }
    if (!finalText) finalText = 'Done.';
    return { reply: finalText, provider: cfg.provider, model: cfg.model };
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

  private geminiTools() {
    return [{
      functionDeclarations: this.tools().map((t: any) => ({
        name: t.function.name,
        description: t.function.description,
        parameters: this.geminiSchema(t.function.parameters ?? { type: 'object', properties: {} }),
      })),
    }];
  }

  private async runToolLoopGemini(cfg: any, key: string, system: string, message: string, serverId: string | undefined, userId: string | undefined, canWrite: boolean): Promise<{ reply: string; provider: string; model: string }> {
    const base = (cfg.baseUrl || this.defaultBaseUrl('gemini')).replace(/\/$/, '');
    const contents: any[] = [{ role: 'user', parts: [{ text: message.trim() }] }];
    let finalText = '';
    const tools = this.geminiTools();
    for (let i = 0; i < 12; i++) {
      const res = await fetch(`${base}/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents,
          tools,
          toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
        }),
      });
      if (!res.ok) throw new BadRequestException(`AI request failed (${res.status})`);
      const data: any = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts;
      const list: any[] = Array.isArray(parts) ? parts : [];
      const calls = list.filter((p: any) => p?.functionCall);
      if (!calls.length) {
        finalText = list.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('');
        break;
      }
      const modelParts = list.filter((p: any) => p?.functionCall || (typeof p?.text === 'string' && p.text));
      contents.push({ role: 'model', parts: modelParts });
      const responses: any[] = [];
      for (const part of calls) {
        const name = String(part.functionCall?.name ?? '');
        let args: any = part.functionCall?.args ?? {};
        if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
        const result = (canWrite && serverId && userId)
          ? await this.executeTool(name, args, serverId, userId)
          : JSON.stringify({ error: 'Tool execution disabled (safety mode read-only or no server).' });
        let obj: any;
        try { obj = JSON.parse(result); } catch { obj = { result }; }
        responses.push({ functionResponse: { name, response: obj && typeof obj === 'object' ? obj : { result: obj } } });
      }
      contents.push({ role: 'user', parts: responses });
    }
    if (!finalText) finalText = 'Done.';
    return { reply: finalText, provider: cfg.provider, model: cfg.model };
  }

  async chat(message: string, serverId?: string, userId?: string, override?: { provider?: string; model?: string; baseUrl?: string; apiKey?: string }, elevated: boolean = false): Promise<{ reply: string; provider: string; model: string }> {
    if (!message?.trim()) throw new BadRequestException('Message required');
    if (message.length > 4000) throw new BadRequestException('Message is too long');
    const { cfg, key } = await this.resolveConfig(userId, override);
    const context = await this.contextFor(serverId, userId);
    const admin = userId ? await this.isAdminUser(userId) : false;
    const safety = userId ? await this.safetyMode(userId) : 'read-only';
    const canWrite = Boolean(admin && elevated && safety === 'tools' && serverId);
    const system = [
      'You are the SILENTPANEL assistant for a Minecraft hosting panel.',
      'Give short, accurate, practical answers. Never claim an action was executed unless a tool result confirms it.',
      'When suggesting in-game commands, show the exact command the user can paste into the console.',
      canWrite ? 'You have full server management through the provided tools: read/list/write/delete files anywhere in the server data folder, search Modrinth, install/uninstall plugins, start/stop/restart, change settings and send commands. Use them when the user asks and never say you cannot.' : 'Tool execution is disabled; only advise.',
      context ? `Current server context:\n${context}` : '',
    ].filter(Boolean).join('\n');
    if (!canWrite) {
      return this.callProvider(cfg, key!, system, message.trim());
    }
    if (cfg.provider === 'gemini') {
      return this.runToolLoopGemini(cfg, key!, system, message, serverId, userId, canWrite);
    }
    return this.runToolLoopOpenAI(cfg, key!, system, message, serverId, userId, canWrite);
  }

  private async callProvider(cfg: AiConfig, key: string, system: string, message: string) {
    if (cfg.provider === 'gemini') {
      const base = cfg.baseUrl || this.defaultBaseUrl('gemini');
      const res = await fetch(`${base}/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: message }] }],
        }),
      });
      if (!res.ok) throw new BadRequestException(`AI request failed (${res.status})`);
      const data: any = await res.json();
      const reply = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
      if (!reply) throw new BadRequestException('AI returned an empty response');
      return { reply, provider: cfg.provider, model: cfg.model };
    }
    const base = (cfg.provider === 'openai' || cfg.provider === 'openai-compatible' ? (cfg.baseUrl || this.defaultBaseUrl('openai')) : this.defaultBaseUrl(cfg.provider)).replace(/\/$/, '');
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: message },
        ],
      }),
    });
    if (!res.ok) throw new BadRequestException(`AI request failed (${res.status})`);
    const data: any = await res.json();
    const reply = data?.choices?.[0]?.message?.content ?? '';
    if (!reply) throw new BadRequestException('AI returned an empty response');
    return { reply, provider: cfg.provider, model: cfg.model };
  }
}
