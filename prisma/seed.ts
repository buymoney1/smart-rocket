import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../lib/auth/password";
import referenceJson from "../data/reference-stats.json";

const prisma = new PrismaClient();

async function main() {
  // --- Reference dataset metadata -----------------------------------------
  const ref = referenceJson as unknown as {
    source: string;
    generatedAt: string;
    datasetInfo: { rows: number; uniquePlayers: number };
    modes: unknown;
    overall: unknown;
  };

  const refName = "TTSWING-main";
  const existing = await prisma.referenceDatasetMeta.findFirst({ where: { name: refName } });
  if (existing) {
    await prisma.referenceDatasetMeta.update({
      where: { id: existing.id },
      data: {
        source: ref.source,
        generatedAt: new Date(ref.generatedAt),
        rowCount: ref.datasetInfo.rows,
        playerCount: ref.datasetInfo.uniquePlayers,
        version: "2025.1",
        stats: referenceJson as object,
      },
    });
    console.log("Updated reference dataset metadata.");
  } else {
    await prisma.referenceDatasetMeta.create({
      data: {
        name: refName,
        source: ref.source,
        generatedAt: new Date(ref.generatedAt),
        rowCount: ref.datasetInfo.rows,
        playerCount: ref.datasetInfo.uniquePlayers,
        version: "2025.1",
        stats: referenceJson as object,
      },
    });
    console.log("Created reference dataset metadata.");
  }

  // --- Algorithm version ---------------------------------------------------
  await prisma.algorithmVersion.upsert({
    where: { version: "ttswing-engine-1.0.0" },
    create: {
      version: "ttswing-engine-1.0.0",
      description: "Adaptive-threshold swing detection + nearest-centroid mode classification + reference benchmark + rule-based coaching.",
    },
    update: {},
  });

  // --- Admin account -------------------------------------------------------
  const adminEmail = (process.env.ADMIN_EMAIL || "admin@ttswing.local").toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "Admin12345!";
  const admin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!admin) {
    await prisma.user.create({
      data: {
        email: adminEmail,
        name: "Administrator",
        role: "ADMIN",
        passwordHash: hashPassword(adminPassword),
        profile: { create: { fullName: "Administrator" } },
      },
    });
    console.log(`Created admin account: ${adminEmail}`);
  } else {
    console.log(`Admin account already exists: ${adminEmail}`);
  }

  console.log("Seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
