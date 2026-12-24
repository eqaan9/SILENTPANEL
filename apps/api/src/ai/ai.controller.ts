import { Controller, Get, Post, Body, Req, UseGuards } from '@nestjs/common';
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
