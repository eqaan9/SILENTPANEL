import { Injectable, ServiceUnavailableException, BadRequestException } from '@nestjs/common';

@Injectable()
export class AiService {
  private key(): string | null {
    return process.env.OPENAI_API_KEY || null;
  }

  async chat(message: string): Promise<{ reply: string }> {
    if (!message?.trim()) throw new BadRequestException('Message required');
    const key = this.key();
    if (!key) throw new ServiceUnavailableException('AI not configured');
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        messages: [{ role: 'user', content: message }],
      }),
    });
    if (!res.ok) throw new BadRequestException('AI request failed');
    const data: any = await res.json();
    const reply = data?.choices?.[0]?.message?.content ?? '';
    return { reply };
  }
}