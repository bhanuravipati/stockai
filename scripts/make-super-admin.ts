/** Makes an account the super admin. Sign up on the site first, then: npm run make:super-admin -- EMAIL */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("Say which account: npm run make:super-admin -- you@example.com");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const user = await prisma.user.findUnique({ where: { email }, include: { member: true } });
    if (!user) throw new Error(`No account for ${email}. Sign up on the site first.`);
    if (user.member) throw new Error("This person is in an organization. The super admin must not be in one.");
    await prisma.user.update({ where: { email }, data: { superAdmin: true } });
    console.log(`${email} is now the super admin. Reload the site.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
