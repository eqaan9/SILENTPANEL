#!/usr/bin/env node
/* Seeds baseline roles, permissions, themes and settings, then optionally
 * creates the first owner account. Reads ADMIN_USERNAME, ADMIN_EMAIL and
 * ADMIN_PASSWORD from env. Safe to run on every install and update: it never
 * changes existing accounts, passwords, themes or settings.
 */
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const ALL_PERMISSIONS = [
  'dashboard.read', 'activity.read', 'health.read',
  'nodes.read', 'nodes.write', 'locations.read', 'locations.write',
  'allocations.read', 'allocations.write', 'monitoring.read', 'network.read', 'network.write',
  'servers.read', 'servers.create', 'servers.write', 'servers.delete', 'templates.read', 'templates.write', 'eggs.read', 'eggs.write', 'migration.read',
  'users.read', 'users.write', 'roles.read', 'roles.write', 'subusers.read', 'subusers.write', 'invitations.read', 'invitations.write', 'audit.read',
  'domains.read', 'domains.write', 'dns.read', 'dns.write', 'cloudflare.read', 'cloudflare.write', 'tunnels.read', 'tunnels.write', 'ssl.read',
  'marketplace.read', 'marketplace.install', 'plugins.read', 'themes.read', 'themes.write', 'backups.read', 'backups.write', 'schedules.read', 'schedules.write',
  'settings.read', 'settings.write', 'database.read', 'storage.read', 'api.read', 'api.write', 'ai.read', 'ai.write', 'email.read', 'auth.read', 'logs.read', 'maintenance.write',
];

const ROLE_PERMISSIONS = {
  owner: ['*'],
  administrator: ['*'],
  moderator: ALL_PERMISSIONS.filter((p) => !['users.write', 'roles.write', 'settings.write', 'database.read', 'api.write', 'auth.read'].includes(p)),
  support: ALL_PERMISSIONS.filter((p) => p.endsWith('.read') || p === 'servers.write' || p === 'backups.read'),
  customer: ['servers.read', 'servers.create', 'backups.read', 'backups.write', 'marketplace.read', 'marketplace.install', 'schedules.read', 'schedules.write', 'tunnels.read', 'tunnels.write', 'themes.read', 'ai.read'],
};

const THEMES = [
  { name: 'Obsidian', slug: 'obsidian', description: 'Deep dark obsidian with violet glow', featured: true, previewUrl: '/themes/obsidian.svg', colors: { background: '#080b12', surface: '#0f141f', surface2: '#161d2c', border: '#243044', foreground: '#e6edf7', muted: '#8b9bb4', primary: '#7c5cff', accent: '#22d3ee', success: '#34d399', warning: '#fbbf24', danger: '#f87171' }, radius: '0.75rem', font: 'system', cursor: 'default', particles: 'embers', motion: 'full' },
  { name: 'Emerald', slug: 'emerald', description: 'Lush emerald forest palette', featured: true, previewUrl: '/themes/emerald.svg', colors: { background: '#07120d', surface: '#0c1c14', surface2: '#12271c', border: '#1e3d2c', foreground: '#e7f6ee', muted: '#8db8a0', primary: '#10b981', accent: '#6ee7b7', success: '#34d399', warning: '#fbbf24', danger: '#fb7185' }, radius: '0.75rem', font: 'system', cursor: 'default', particles: 'leaves', motion: 'full' },
  { name: 'Nether', slug: 'nether', description: 'Blazing nether fortress tones', featured: true, previewUrl: '/themes/nether.svg', colors: { background: '#140806', surface: '#1f0d0a', surface2: '#2a1310', border: '#4a201a', foreground: '#fdeee8', muted: '#c79a8d', primary: '#ef4444', accent: '#fb923c', success: '#4ade80', warning: '#facc15', danger: '#ff5d5d' }, radius: '0.375rem', font: 'system', cursor: 'sword', particles: 'embers', motion: 'full' },
  { name: 'Ender', slug: 'ender', description: 'End dimension void purple', featured: false, previewUrl: '/themes/ender.svg', colors: { background: '#0b0714', surface: '#140d24', surface2: '#1d1433', border: '#34245c', foreground: '#efe9ff', muted: '#a493c9', primary: '#a855f7', accent: '#d8b4fe', success: '#4ade80', warning: '#fbbf24', danger: '#f472b6' }, radius: '1rem', font: 'system', cursor: 'sword', particles: 'portals', motion: 'full' },
  { name: 'Diamond', slug: 'diamond', description: 'Bright diamond cyan accents', featured: true, previewUrl: '/themes/diamond.svg', colors: { background: '#06101a', surface: '#0b1b2b', surface2: '#10263b', border: '#1b3d5c', foreground: '#e6f4ff', muted: '#8fb3d1', primary: '#38bdf8', accent: '#67e8f9', success: '#34d399', warning: '#fbbf24', danger: '#fb7185' }, radius: '0.75rem', font: 'system', cursor: 'default', particles: 'sparkles', motion: 'full' },
  { name: 'Frost', slug: 'frost', description: 'Cold icy minimal glass', featured: false, previewUrl: '/themes/frost.svg', colors: { background: '#0a1018', surface: '#111a26', surface2: '#182434', border: '#27384d', foreground: '#eaf2fb', muted: '#93a7bf', primary: '#93c5fd', accent: '#bae6fd', success: '#5eead4', warning: '#fde68a', danger: '#fca5a5' }, radius: '0.875rem', font: 'system', cursor: 'default', particles: 'snow', motion: 'full' },
  { name: 'Minimal', slug: 'minimal', description: 'Quiet monochrome, no effects', featured: false, previewUrl: '/themes/minimal.svg', colors: { background: '#0c0c0e', surface: '#141418', surface2: '#1b1b20', border: '#2a2a32', foreground: '#f1f1f5', muted: '#9a9aa8', primary: '#e4e4e7', accent: '#a1a1aa', success: '#86efac', warning: '#fde047', danger: '#fca5a5' }, radius: '0.5rem', font: 'system', cursor: 'default', particles: 'none', motion: 'reduced' },
];

const DEFAULT_SETTINGS = {
  registrationEnabled: true,
  panelName: 'SILENTPANEL',
  registrationRequireInvite: false,
  maintenanceMode: false,
  defaultTheme: 'obsidian',
  serverDefaults: { memoryMb: 2048, cpuLimit: 2, diskMb: 20480 },
  ai: { provider: 'openai', model: '', baseUrl: '' },
};

async function seedPlatform() {
  for (const name of ['owner', 'administrator', 'moderator', 'support', 'customer']) {
    const role = await prisma.role.upsert({ where: { name }, update: {}, create: { name, description: name } });
    const perms = ROLE_PERMISSIONS[name] || [];
    const existing = await prisma.permission.count({ where: { roleId: role.id } });
    if (existing === 0 && perms.length) {
      await prisma.permission.createMany({
        data: perms.map((action) => ({
          roleId: role.id,
          action: action === '*' ? '*' : action.split('.')[0],
          resource: action === '*' ? '*' : action.split('.').slice(1).join('.'),
        })),
        skipDuplicates: true,
      });
    }
  }
  for (const t of THEMES) {
    const manifest = { colors: t.colors, radius: t.radius, font: t.font, cursor: t.cursor, particles: t.particles, motion: t.motion, description: t.description };
    await prisma.theme.upsert({
      where: { slug: t.slug },
      update: { name: t.name, previewUrl: t.previewUrl, featured: t.featured, manifest },
      create: { name: t.name, slug: t.slug, author: 'SILENTPANEL', version: '1.0.0', featured: t.featured, previewUrl: t.previewUrl, manifest },
    });
  }
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.systemSetting.upsert({ where: { key }, update: {}, create: { key, value } });
  }
}

async function main() {
  await seedPlatform();

  const username = (process.env.ADMIN_USERNAME || '').trim();
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!username && !email) {
    console.log('Roles, permissions, themes and settings seeded. No administrator creation requested.');
    return;
  }
  if (!username || !email || !password) {
    throw new Error('ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD are all required.');
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('ADMIN_EMAIL is not a valid email address.');
  }
  if (username.length < 3) {
    throw new Error('ADMIN_USERNAME must be at least 3 characters.');
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters.');
  }

  const ownerRole = await prisma.role.findUnique({ where: { name: 'owner' } });
  const existing = await prisma.user.findFirst({ where: { OR: [{ email }, { username }] } });

  if (existing) {
    if (existing.roleId !== ownerRole.id) {
      await prisma.user.update({ where: { id: existing.id }, data: { roleId: ownerRole.id } });
    }
    console.log(`Administrator account already exists (${existing.email}). Password was not changed.`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({ data: { email, username, passwordHash, roleId: ownerRole.id } });
  console.log(`Administrator account created: ${user.email} (${user.username})`);
}

main()
  .catch((err) => {
    console.error(`bootstrap-admin failed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
