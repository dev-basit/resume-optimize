import { requireAdmin } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { createDomain, listDomains } from "@/services/domains/EngineeringDomainService";

export const GET = handle("api/engineering-domains", async () => {
  await requireAdmin();
  return json({ domains: await listDomains() });
});

export const POST = handle("api/engineering-domains", async (request: Request) => {
  await requireAdmin();
  const domain = await createDomain(await readJson(request));
  return json({ domain }, 201);
});
