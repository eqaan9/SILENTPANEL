import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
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

  async create(data: { name: string; slug: string; author?: string; version: string; manifest?: any; previewUrl?: string; featured?: boolean }) {
    const existing = await prisma.theme.findUnique({ where: { slug: data.slug } });
    if (existing) throw new ConflictException('Theme slug already exists');
    return prisma.theme.create({
      data: {
        name: data.name,
        slug: data.slug,
        author: data.author,
        version: data.version,
        manifest: data.manifest ?? {},
        previewUrl: data.previewUrl,
        featured: data.featured ?? false,
      },
    });
  }

  async adminUpdate(id: string, data: { name?: string; author?: string; version?: string; manifest?: any; previewUrl?: string; featured?: boolean }) {
    await this.get(id);
    return prisma.theme.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.author !== undefined ? { author: data.author } : {}),
        ...(data.version !== undefined ? { version: data.version } : {}),
        ...(data.manifest !== undefined ? { manifest: data.manifest } : {}),
        ...(data.previewUrl !== undefined ? { previewUrl: data.previewUrl } : {}),
        ...(data.featured !== undefined ? { featured: data.featured } : {}),
      },
    });
  }

  async remove(id: string) {
    await this.get(id);
    await prisma.userTheme.deleteMany({ where: { themeId: id } });
    return prisma.theme.delete({ where: { id } });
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