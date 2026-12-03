import { requireProfile } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { handle } from "@/lib/http";
import { getPdf } from "@/services/processing/GeneratedDocumentRepository";
import { assertRunAccess } from "@/services/processing/ProcessingService";
import { isDocumentType } from "@/types/documents";

type Ctx = { params: Promise<{ id: string; type: string }> };

export const GET = handle("api/processing/[id]/documents/[type]/file", async (request: Request, ctx: Ctx) => {
  const profile = await requireProfile();
  const { id, type } = await ctx.params;
  if (!isDocumentType(type)) throw new AppError("NOT_FOUND", "Unknown document type.", 404);
  await assertRunAccess(profile, id);

  const pdf = await getPdf(id, type);
  if (!pdf) throw new AppError("NOT_FOUND", "The PDF has not been generated yet.", 404);

  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(pdf.data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${pdf.fileName.replace(/"/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
});
