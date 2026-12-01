import { requireProfile } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { createDomain, listDomains } from "@/services/domains/EngineeringDomainService";

export const GET = handle("api/engineering-domains", async () => {
  await requireProfile();
  return json({ domains: await listDomains() });
});

export const POST = handle("api/engineering-domains", async (request: Request) => {
  await requireProfile();
  const domain = await createDomain(await readJson(request));
  return json({ domain }, 201);
});
