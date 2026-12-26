import { Controller, Get, Post, Delete, Body, Param, Req, Res, UseGuards, Query } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AiServerService } from './ai-server.service';

@Controller('servers/:id/ai')
@UseGuards(JwtAuthGuard)
export class AiServerController {
  constructor(private readonly svc: AiServerService) {}

  @Get('config')
  getConfig(@Param('id') id: string, @Req() req: any) {
    return this.svc.getConfig(id, req.user.sub);
  }

  @Post('config')
  saveConfig(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.svc.saveConfig(id, req.user.sub, body ?? {});
  }

  @Delete('config')
  removeConfig(@Param('id') id: string, @Req() req: any) {
    return this.svc.removeConfig(id, req.user.sub);
  }

  @Post('config/test')
  testConfig(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.svc.testConfig(id, req.user.sub, body ?? {});
  }

  @Get('conversations')
  conversations(@Param('id') id: string, @Req() req: any) {
    return this.svc.conversations(id, req.user.sub);
  }

  @Post('conversations')
  createConversation(@Param('id') id: string, @Body() body: { title?: string }, @Req() req: any) {
    return this.svc.createConversation(id, req.user.sub, body?.title);
  }

  @Get('conversations/:conversationId/messages')
  messages(@Param('id') id: string, @Param('conversationId') conversationId: string, @Req() req: any) {
    return this.svc.messages(id, conversationId, req.user.sub);
  }

  @Delete('conversations/:conversationId')
  deleteConversation(@Param('id') id: string, @Param('conversationId') conversationId: string, @Req() req: any) {
    return this.svc.deleteConversation(id, conversationId, req.user.sub);
  }

  @Get('actions')
  actions(@Param('id') id: string, @Req() req: any) {
    return this.svc.actions(id, req.user.sub);
  }

  @Post('actions/:actionId/approve')
  approve(@Param('id') id: string, @Param('actionId') actionId: string, @Req() req: any) {
    return this.svc.approveAction(id, actionId, req.user.sub);
  }

  @Post('actions/:actionId/reject')
  reject(@Param('id') id: string, @Param('actionId') actionId: string, @Req() req: any) {
    return this.svc.rejectAction(id, actionId, req.user.sub);
  }

  @Post('chat/stream')
  async chatStream(@Param('id') id: string, @Body() body: any, @Req() req: any, @Res() res: Response) {
    // Enforce ownership before opening the SSE stream so an unauthorized user
    // receives a real 403/404 response instead of a stream that starts with 201.
    try {
      await this.svc.assertAccess(id, req.user.sub);
    } catch (e: any) {
      const status = typeof e?.getStatus === 'function' ? e.getStatus() : 400;
      res.status(status).json({ statusCode: status, message: e?.message ?? 'Request failed' });
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    const send = (event: any) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    try {
      await this.svc.streamChat(
        id,
        req.user.sub,
        body?.message ?? '',
        {
          conversationId: body?.conversationId || undefined,
          provider: body?.provider,
          model: body?.model,
          baseUrl: body?.baseUrl,
          apiKey: body?.apiKey,
        },
        send,
        controller.signal,
      );
    } catch (e: any) {
      send({ type: 'error', error: String(e?.message ?? e) });
    } finally {
      if (!res.writableEnded) res.end();
    }
  }
}
