import { requireProfile } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";
import { deleteProcessing, getProcessing } from "@/services/processing/ProcessingService";

type Ctx = RouteContext<"/api/processing/[id]">;

export const GET = handle("api/processing/[id]", async (_req: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  return json({ run: await getProcessing(id) });
});

export const DELETE = handle("api/processing/[id]", async (_req: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  await deleteProcessing(id);
  return new Response(null, { status: 204 });
});
