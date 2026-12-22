import { Injectable } from '@nestjs/common';
import { prisma } from '../prisma';

@Injectable()
export class IntegrationsService {
  async save(userId: string, provider: string, data: string) {
    return prisma.integration.upsert({
      where: { userId_provider: { userId, provider } },
      update: { encryptedData: data },
      create: { userId, provider, encryptedData: data },
    });
  }

  async get(userId: string, provider: string) {
    return prisma.integration.findUnique({ where: { userId_provider: { userId, provider } } });
  }

  async remove(userId: string, provider: string) {
    return prisma.integration.delete({ where: { userId_provider: { userId, provider } } }).catch(() => null);
  }
}