import { Controller, Get, Post, Delete, Body, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AiService } from './ai.service';
import { ChatDto } from './dto/chat.dto';

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(private readonly svc: AiService) {}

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
    });
  }
}
