import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
const prisma = new PrismaClient();
const BASE = "http://localhost:3999"; const hash = (t) => createHash("sha256").update(t).digest("hex");
const u = await prisma.profile.findFirst({ select: { id: true } });
const token = randomBytes(32).toString("base64url");
await prisma.session.create({ data: { id: hash(token), profileId: u.id, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now()+3600e3).toISOString() } });
const cookie = { Cookie: `ro_session=${token}` };
const runs = await prisma.jobGeneratedDocument.findMany({ distinct: ["processingId"], select: { processingId: true } });
for (const { processingId } of runs) for (const type of ["resume","cover_letter"]) {
  const r = await fetch(`${BASE}/api/processing/${processingId}/documents/${type}`, { method: "POST", headers: cookie });
  console.log(`regen ${processingId.slice(0,8)} ${type}: ${r.status}`);
}
await prisma.session.deleteMany({ where: { id: hash(token) } }); await prisma.$disconnect();
