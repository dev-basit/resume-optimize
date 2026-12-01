import { requireProfile } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { handle } from "@/lib/http";
import { getLayoutFile } from "@/services/pdfLayouts/PdfLayoutService";
import { isDocumentType } from "@/types/documents";

type Ctx = { params: Promise<{ type: string }> };

export const GET = handle("api/pdf-layouts/[type]/file", async (request: Request, ctx: Ctx) => {
  await requireProfile();
  const { type } = await ctx.params;
  if (!isDocumentType(type)) throw new AppError("NOT_FOUND", "Unknown layout type.", 404);

  const file = await getLayoutFile(type);
  if (!file) throw new AppError("NOT_FOUND", "No reference PDF has been uploaded for this type.", 404);

  const download = new URL(request.url).searchParams.get("download") === "1";
  const disposition = download ? "attachment" : "inline";
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${file.fileName.replace(/"/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
});
