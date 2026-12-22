import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  for (const name of ['owner', 'administrator', 'moderator', 'support', 'customer']) {
    await prisma.role.upsert({
      where: { name },
      update: {},
      create: { name, description: name },
    });
  }
  console.log('Seeded roles');
}

main().finally(() => prisma.$disconnect());