import { requireProfile } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { deleteDomain, getDomain, listTemplates, updateDomain } from "@/services/domains/EngineeringDomainService";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle("api/engineering-domains/[id]", async (_req: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  return json({ domain: await getDomain(id), templates: await listTemplates(id) });
});

export const PUT = handle("api/engineering-domains/[id]", async (request: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  return json({ domain: await updateDomain(id, await readJson(request)) });
});

export const DELETE = handle("api/engineering-domains/[id]", async (_req: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  await deleteDomain(id);
  return new Response(null, { status: 204 });
});
