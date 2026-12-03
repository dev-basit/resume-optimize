import { requireProfile } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { handle, json } from "@/lib/http";
import { getStatus } from "@/services/processing/GeneratedDocumentRepository";
import { assertRunAccess } from "@/services/processing/ProcessingService";
import { renderAndStorePdf } from "@/services/pdf/TailoredPdfService";
import { isDocumentType } from "@/types/documents";

type Ctx = { params: Promise<{ id: string; type: string }> };

// PDF rendering runs inline; allow a little time.
export const maxDuration = 60;

async function parse(ctx: Ctx) {
  const { id, type } = await ctx.params;
  if (!isDocumentType(type)) throw new AppError("NOT_FOUND", "Unknown document type.", 404);
  return { id, type };
}

/** Status of a run's generated document (tailored JSON present, PDF rendered). */
export const GET = handle("api/processing/[id]/documents/[type]", async (_req: Request, ctx: Ctx) => {
  const profile = await requireProfile();
  const { id, type } = await parse(ctx);
  await assertRunAccess(profile, id);
  return json({ document: await getStatus(id, type) });
});

/** Part B: render (or re-render) the PDF from the stored tailored JSON. */
export const POST = handle("api/processing/[id]/documents/[type]", async (_req: Request, ctx: Ctx) => {
  const profile = await requireProfile();
  const { id, type } = await parse(ctx);
  await assertRunAccess(profile, id);
  return json({ document: await renderAndStorePdf(id, type) });
});
