import { Injectable } from '@nestjs/common';
import { prisma } from '../prisma';
import * as crypto from 'crypto';

function key(): Buffer {
  const secret = process.env.INTEGRATIONS_KEY || process.env.JWT_SECRET || '';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}

function decryptSecret(value: string): string {
  if (!value.startsWith('enc:v1:')) return value; // legacy plaintext rows stay readable
  try {
    const [, , ivB64, tagB64, dataB64] = value.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

@Injectable()
export class IntegrationsService {
  async save(userId: string, provider: string, data: string) {
    const encryptedData = encryptSecret(data);
    const rec = await prisma.integration.upsert({
      where: { userId_provider: { userId, provider } },
      update: { encryptedData },
      create: { userId, provider, encryptedData },
    });
    return { id: rec.id, provider: rec.provider, createdAt: rec.createdAt, updatedAt: rec.updatedAt };
  }

  async get(userId: string, provider: string) {
    const rec = await prisma.integration.findUnique({ where: { userId_provider: { userId, provider } } });
    if (!rec) return null;
    const decrypted = decryptSecret(rec.encryptedData);
    if (rec.encryptedData.startsWith('enc:v1:') && !decrypted) return null;
    return { ...rec, encryptedData: decrypted };
  }

  async remove(userId: string, provider: string) {
    return prisma.integration.delete({ where: { userId_provider: { userId, provider } } }).catch(() => null);
  }
}
