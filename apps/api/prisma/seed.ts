import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/auth/password.util';
import { DEFAULT_ADDRESSES, DEFAULT_SHIFTS, getDefaultUsers } from '../src/db/default-seed';

async function main() {
  const prisma = new PrismaClient();
  try {
    for (const u of getDefaultUsers()) {
      await prisma.user.upsert({
        where: { username: u.username },
        update: {},
        create: {
          username: u.username,
          name: u.name,
          passwordHash: hashPassword(u.password),
          active: true,
        },
      });
    }

    for (const s of DEFAULT_SHIFTS) {
      await prisma.shiftRepresentative.upsert({
        where: { shiftCode: s.shiftCode },
        update: {},
        create: s,
      });
    }

    for (const a of DEFAULT_ADDRESSES) {
      await prisma.alternateAddress.upsert({
        where: { sapClientId: a.sapClientId },
        update: {},
        create: a,
      });
    }

    console.log('Seed PostgreSQL PiSA Texcoco completado.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
