import { requireProfile } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";
import { listStatuses } from "@/services/processing/GeneratedDocumentRepository";
import { assertRunAccess } from "@/services/processing/ProcessingService";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle("api/processing/[id]/documents", async (_req: Request, ctx: Ctx) => {
  const profile = await requireProfile();
  const { id } = await ctx.params;
  await assertRunAccess(profile, id);
  return json({ documents: await listStatuses(id) });
});
