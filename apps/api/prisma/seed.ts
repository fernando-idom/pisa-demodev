import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/auth/password.util';
import {
  DEFAULT_ADDRESSES,
  DEFAULT_CENTERS,
  DEFAULT_REPRESENTATIVES,
  getDefaultUsers,
} from '../src/db/default-seed';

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

    for (const rep of DEFAULT_REPRESENTATIVES) {
      await prisma.legalRepresentative.upsert({
        where: { id: rep.id },
        update: {
          representativeName: rep.representativeName,
          roleTitle: rep.roleTitle,
          sealCode: rep.sealCode,
        },
        create: rep,
      });
    }

    for (const c of DEFAULT_CENTERS) {
      await prisma.sapCenter.upsert({
        where: { code: c.code },
        update: {
          name: c.name,
          societyName: c.societyName,
          erpSystem: c.erpSystem,
          representativeId: c.representativeId,
        },
        create: c,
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
