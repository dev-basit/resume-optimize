// Idempotent seed for a fresh database: the twelve predefined engineering
// domains and a default admin/admin login (only when no profile exists).
// Mirrors the behavior the SQLite build applied on first run.
// Runs via `npx prisma db seed`.
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const PREDEFINED_DOMAINS = [
  "full_stack_engineering",
  "frontend_engineering",
  "backend_engineering",
  "ai_ml_engineering",
  "llm_genai_engineering",
  "devops_engineering",
  "data_engineering",
  "mobile_app_development",
  "crm_development",
  "cms_development",
  "seo_digital_marketing",
  "software_security",
];

const normalize = (s) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const humanize = (n) => n.split("_").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

/** Same scheme as lib/auth/password.ts: scrypt$<saltHex>$<hashHex>. */
function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${scryptSync(password, salt, 64).toString("hex")}`;
}

try {
  const existing = await prisma.engineeringDomain.findMany({ select: { name: true } });
  const have = new Set(existing.map((d) => normalize(d.name)));
  let position = (await prisma.engineeringDomain.aggregate({ _max: { position: true } }))._max.position ?? -1;
  for (const name of PREDEFINED_DOMAINS) {
    if (have.has(normalize(name))) continue;
    const now = new Date().toISOString();
    await prisma.engineeringDomain.create({
      data: { id: randomUUID(), name, label: humanize(name), position: ++position, createdAt: now, updatedAt: now },
    });
    console.log(`seeded domain ${name}`);
  }

  if ((await prisma.profile.count()) === 0) {
    const now = new Date().toISOString();
    await prisma.profile.create({
      data: { id: randomUUID(), username: "admin", passwordHash: hashPassword("admin"), profileInfoJson: "{}", role: "admin", createdAt: now, updatedAt: now },
    });
    console.log("seeded default profile admin/admin (role admin)");
  }

  console.log("seed complete");
} finally {
  await prisma.$disconnect();
}
