import { Injectable, NotFoundException } from '@nestjs/common';
import { prisma } from '../prisma';

@Injectable()
export class ThemesService {
  async list() {
    return prisma.theme.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async get(id: string) {
    const t = await prisma.theme.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Theme not found');
    return t;
  }

  async install(userId: string, themeId: string) {
    await this.get(themeId);
    return prisma.userTheme.upsert({
      where: { userId_themeId: { userId, themeId } },
      update: {},
      create: { userId, themeId, active: false },
    });
  }

  async activate(userId: string, themeId: string) {
    await this.get(themeId);
    await prisma.userTheme.updateMany({ where: { userId }, data: { active: false } });
    return prisma.userTheme.upsert({
      where: { userId_themeId: { userId, themeId } },
      update: { active: true },
      create: { userId, themeId, active: true },
    });
  }

  async me(userId: string) {
    return prisma.userTheme.findFirst({
      where: { userId, active: true },
      include: { theme: true },
    });
  }

  async update(userId: string, data: { themeId?: string; customCss?: string; settings?: any }) {
    if (data.themeId) {
      await this.activate(userId, data.themeId);
    }
    const active = await this.me(userId);
    if (!active) throw new NotFoundException('No active theme');
    return prisma.userTheme.update({
      where: { id: active.id },
      data: {
        ...(data.customCss !== undefined ? { customCss: data.customCss } : {}),
        ...(data.settings !== undefined ? { settings: data.settings } : {}),
      },
      include: { theme: true },
    });
  }
}