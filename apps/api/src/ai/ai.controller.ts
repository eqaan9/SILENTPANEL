import { Controller, Get, Post, Delete, Body, Req, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
const jwt = require('jsonwebtoken');
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AiService } from './ai.service';
import { ChatDto } from './dto/chat.dto';

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(private readonly svc: AiService) {}

  private elevated(req: any): boolean {
    const token = req.headers?.['x-admin-token'];
    if (!token || typeof token !== 'string') return false;
    try {
      const payload: any = jwt.verify(token, process.env.JWT_SECRET as string);
      return Boolean(payload?.adminVerified && payload?.sub === req.user?.sub);
    } catch { return false; }
  }

  @Get('status')
  status() {
    return this.svc.status();
  }

  @Get('config')
  config(@Req() req: any) {
    return this.svc.getUserConfig(req.user.sub);
  }

  @Post('config')
  saveConfig(@Req() req: any, @Body() body: { provider?: string; model?: string; baseUrl?: string; apiKey?: string; safetyMode?: string }) {
    return this.svc.saveUserConfig(req.user.sub, body);
  }

  @Delete('config')
  removeConfig(@Req() req: any) {
    return this.svc.removeUserConfig(req.user.sub);
  }

  @Post('chat')
  chat(@Req() req: any, @Body() body: ChatDto) {
    return this.svc.chat(body.message, body.serverId, req.user.sub, {
      provider: body.provider,
      model: body.model,
      baseUrl: body.baseUrl,
      apiKey: body.apiKey,
    }, this.elevated(req));
  }

  @Post('chat/stream')
  async chatStream(@Req() req: any, @Res() res: Response, @Body() body: ChatDto) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    const send = (data: any) => res.write(`data: ${JSON.stringify(data)}\n\n`);
    const admin = await this.svc.isAdminUser(req.user.sub);
    const safety = await this.svc.safetyMode(req.user.sub);
    const elevated = this.elevated(req);
    const canWrite = admin && elevated && safety === 'tools' && Boolean(body.serverId);
    if (canWrite) {
      try {
        const result = await this.svc.chat(body.message, body.serverId, req.user.sub, {
          provider: body.provider, model: body.model, baseUrl: body.baseUrl, apiKey: body.apiKey,
        }, elevated);
        send({ text: result.reply });
        send({ done: true });
      } catch (e: any) {
        send({ error: e?.message ?? 'Chat failed' });
      } finally {
        res.end();
      }
      return;
    }
    try {
      const { cfg, key } = await this.svc.resolveConfig(req.user.sub, {
        provider: body.provider, model: body.model, baseUrl: body.baseUrl, apiKey: body.apiKey,
      });
      const context = await this.svc.contextFor(body.serverId, req.user.sub);
      const system = [
        'You are the SILENTPANEL assistant for a Minecraft hosting panel.',
        'Give short, accurate, practical answers. Never claim an action was executed.',
        context ? `Current server context:\n${context}` : '',
      ].filter(Boolean).join('\n');

      if (cfg.provider === 'gemini') {
        const base = cfg.baseUrl || this.svc.defaultBaseUrl('gemini');
        const r = await fetch(`${base}/models/${encodeURIComponent(cfg.model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: body.message }] }],
          }),
        });
        if (!r.ok || !r.body) { send({ error: `AI request failed (${r.status})` }); res.end(); return; }
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = dec.decode(value, { stream: true });
          for (const line of chunk.split('\n')) {
            if (!line.startsWith('data:')) continue;
            try {
              const json = JSON.parse(line.slice(5).trim());
              const text = json?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') ?? '';
              if (text) send({ text });
            } catch {}
          }
        }
      } else {
        const base = (cfg.provider === 'openai' || cfg.provider === 'openai-compatible' ? (cfg.baseUrl || this.svc.defaultBaseUrl('openai')) : this.svc.defaultBaseUrl(cfg.provider)).replace(/\/$/, '');
        const r = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model: cfg.model,
            stream: true,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: body.message },
            ],
          }),
        });
        if (!r.ok || !r.body) { send({ error: `AI request failed (${r.status})` }); res.end(); return; }
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (payload === '[DONE]') continue;
            try {
              const json = JSON.parse(payload);
              const text = json?.choices?.[0]?.delta?.content ?? '';
              if (text) send({ text });
            } catch {}
          }
        }
      }
      send({ done: true });
    } catch (e: any) {
      send({ error: e?.message ?? 'Streaming failed' });
    } finally {
      res.end();
    }
  }
}
