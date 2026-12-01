import { requireProfile } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { handle, json, readJson } from "@/lib/http";
import { deleteTemplate, listTemplates, upsertTemplate } from "@/services/domains/EngineeringDomainService";
import { isDocumentType } from "@/types/documents";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle("api/engineering-domains/[id]/templates", async (_req: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  return json({ templates: await listTemplates(id) });
});

export const PUT = handle("api/engineering-domains/[id]/templates", async (request: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  const body = (await readJson(request, 1_000_000)) as { type?: unknown; content?: unknown };
  return json({ template: await upsertTemplate(id, body?.type, body?.content) });
});

export const DELETE = handle("api/engineering-domains/[id]/templates", async (request: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  const type = new URL(request.url).searchParams.get("type");
  if (!isDocumentType(type)) throw new AppError("VALIDATION_ERROR", "A valid type query parameter is required.", 400);
  await deleteTemplate(id, type);
  return new Response(null, { status: 204 });
});
