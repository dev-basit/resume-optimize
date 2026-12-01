import { requireProfile } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";
import { listStatuses } from "@/services/processing/GeneratedDocumentRepository";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle("api/processing/[id]/documents", async (_req: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  return json({ documents: await listStatuses(id) });
});
