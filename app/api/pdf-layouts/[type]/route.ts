import { requireProfile } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { handle, json } from "@/lib/http";
import { deleteLayout, getLayout, saveLayout } from "@/services/pdfLayouts/PdfLayoutService";
import { isDocumentType } from "@/types/documents";

type Ctx = { params: Promise<{ type: string }> };

const MAX_BYTES = 10 * 1024 * 1024;

async function docType(ctx: Ctx) {
  const { type } = await ctx.params;
  if (!isDocumentType(type)) throw new AppError("NOT_FOUND", "Unknown layout type.", 404);
  return type;
}

export const GET = handle("api/pdf-layouts/[type]", async (_req: Request, ctx: Ctx) => {
  await requireProfile();
  return json({ layout: await getLayout(await docType(ctx)) });
});

export const PUT = handle("api/pdf-layouts/[type]", async (request: Request, ctx: Ctx) => {
  await requireProfile();
  const type = await docType(ctx);

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    throw new AppError("VALIDATION_ERROR", "Attach a PDF file to upload.", 400);
  }
  if (file.size > MAX_BYTES) throw new AppError("FILE_TOO_LARGE", "The PDF is too large (maximum 10 MB).", 413);

  const data = new Uint8Array(await file.arrayBuffer());
  // Verify the PDF magic bytes (%PDF) so only real PDFs are stored.
  if (data.byteLength < 5 || data[0] !== 0x25 || data[1] !== 0x50 || data[2] !== 0x44 || data[3] !== 0x46) {
    throw new AppError("INVALID_FILE", "The file does not look like a PDF.", 400);
  }

  const notes = typeof form.get("notes") === "string" ? (form.get("notes") as string) : "";
  const fileName = file.name || `${type}-layout.pdf`;
  return json({ layout: await saveLayout(type, fileName, data, notes) });
});

export const DELETE = handle("api/pdf-layouts/[type]", async (_req: Request, ctx: Ctx) => {
  await requireProfile();
  await deleteLayout(await docType(ctx));
  return new Response(null, { status: 204 });
});
