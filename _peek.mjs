import { PrismaClient } from "@prisma/client";
const p = new PrismaClient();
const keys = (s) => { try { const o = JSON.parse(s); return Object.fromEntries(Object.entries(o).map(([k,v]) => [k, v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v) : typeof v])); } catch { return "unparseable"; } };
for (const r of await p.profile.findMany({ select: { role: true, profileInfoJson: true } })) console.log("PROFILE", r.role, JSON.stringify(keys(r.profileInfoJson)));
for (const r of await p.jobGeneratedDocument.findMany({ take: 2, orderBy: { updatedAt: "desc" }, select: { type: true, tailoredJson: true } })) console.log("DOC", r.type, JSON.stringify(keys(r.tailoredJson)));
await p.$disconnect();
