import { Injectable, ServiceUnavailableException, BadRequestException } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { prisma } from '../prisma';

type AiConfig = { provider: string; model: string; baseUrl: string };

@Injectable()
export class AiService {
  constructor(private readonly settings: SettingsService) {}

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

  private defaultBaseUrl(provider: string) {
    if (provider === 'gemini') return 'https://generativelanguage.googleapis.com/v1beta';
    if (provider === 'openrouter') return 'https://openrouter.ai/api/v1';
    if (provider === 'ollama') return 'http://127.0.0.1:11434/v1';
    return 'https://api.openai.com/v1';
  }

  private async contextFor(serverId?: string, userId?: string) {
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

  async chat(message: string, serverId?: string, userId?: string, override?: { provider?: string; model?: string; baseUrl?: string; apiKey?: string }): Promise<{ reply: string; provider: string; model: string }> {
    if (!message?.trim()) throw new BadRequestException('Message required');
    if (message.length > 4000) throw new BadRequestException('Message is too long');
    const baseCfg = await this.config();
    const cfg: AiConfig = {
      provider: (override?.provider || baseCfg.provider).toLowerCase(),
      model: override?.model || baseCfg.model,
      baseUrl: override?.baseUrl || baseCfg.baseUrl,
    };
    const key = override?.apiKey || this.apiKey(cfg.provider);
    if (!key) {
      throw new ServiceUnavailableException(`AI is not configured. Provide an API key or set ${this.envKeyName(cfg.provider)} on the API server (provider: ${cfg.provider}).`);
    }
    const context = await this.contextFor(serverId, userId);
    const system = [
      'You are the SILENTPANEL assistant for a Minecraft hosting panel.',
      'Give short, accurate, practical answers. Never claim an action was executed.',
      'When suggesting in-game commands, show the exact command the user can paste into the console.',
      context ? `Current server context:\n${context}` : '',
    ].filter(Boolean).join('\n');
    return this.callProvider(cfg, key!, system, message.trim());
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
