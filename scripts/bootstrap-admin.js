#!/usr/bin/env node
/* Seeds baseline roles and creates the first owner account.
 * Reads credentials from env: ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD.
 * Uses the same bcrypt hashing and Prisma models as the API.
 */
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  for (const name of ['owner', 'administrator', 'moderator', 'support', 'customer']) {
    await prisma.role.upsert({
      where: { name },
      update: {},
      create: { name, description: name },
    });
  }

  const username = (process.env.ADMIN_USERNAME || '').trim();
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!username && !email) {
    console.log('Roles seeded. No administrator creation requested.');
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
  const existing = await prisma.user.findFirst({
    where: { OR: [{ email }, { username }] },
  });

  if (existing) {
    if (existing.roleId !== ownerRole.id) {
      await prisma.user.update({ where: { id: existing.id }, data: { roleId: ownerRole.id } });
    }
    console.log(`Administrator account already exists (${existing.email}). Password was not changed.`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: { email, username, passwordHash, roleId: ownerRole.id },
  });
  console.log(`Administrator account created: ${user.email} (${user.username})`);
}

main()
  .catch((err) => {
    console.error(`bootstrap-admin failed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
