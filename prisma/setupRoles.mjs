// Idempotent roles setup:
//  - Create the admin account (admin/admin, role 'admin') if it does not exist;
//    if it already exists, only ensure its role is 'admin' (password untouched).
//  - Ensure the existing "basit" and "moiz" accounts have role 'business_developer'.
// Never deletes or overwrites any other profile data. Safe to run repeatedly.
// Run: node --env-file=.env prisma/setupRoles.mjs
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/** Same scheme as lib/auth/password.ts: scrypt$<saltHex>$<hashHex>. */
function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${scryptSync(password, salt, 64).toString("hex")}`;
}

try {
  // Business developers: basit and moiz (case-insensitive match).
  for (const username of ["basit", "moiz"]) {
    const row = await prisma.profile.findFirst({ where: { username: { equals: username, mode: "insensitive" } }, select: { id: true, username: true } });
    if (!row) {
      console.log(`skip ${username}: no such profile`);
      continue;
    }
    await prisma.profile.update({ where: { id: row.id }, data: { role: "business_developer", updatedAt: new Date().toISOString() } });
    console.log(`set ${row.username} -> business_developer`);
  }

  // Admin account (admin/admin).
  const admin = await prisma.profile.findFirst({ where: { username: { equals: "admin", mode: "insensitive" } }, select: { id: true } });
  if (admin) {
    await prisma.profile.update({ where: { id: admin.id }, data: { role: "admin", updatedAt: new Date().toISOString() } });
    console.log("admin exists -> ensured role admin (password unchanged)");
  } else {
    const now = new Date().toISOString();
    await prisma.profile.create({
      data: { id: randomUUID(), username: "admin", passwordHash: hashPassword("admin"), profileInfoJson: "{}", role: "admin", createdAt: now, updatedAt: now },
    });
    console.log("created admin/admin (role admin)");
  }

  const summary = await prisma.profile.findMany({ select: { username: true, role: true }, orderBy: { username: "asc" } });
  console.log("roles:", summary.map((p) => `${p.username}=${p.role}`).join(", "));
} finally {
  await prisma.$disconnect();
}
