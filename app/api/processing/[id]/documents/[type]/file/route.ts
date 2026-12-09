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
  // Header values must be ByteStrings (chars <= 255). Names can contain e.g. an en dash,
  // so send an ASCII fallback plus the exact UTF-8 name via RFC 5987 `filename*`.
  const fileName = pdf.fileName.replace(/"/g, "");
  const asciiName = fileName.normalize("NFKD").replace(/[‐-―]/g, "-").replace(/[^\x20-\x7E]/g, "");
  const encodedName = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(new Uint8Array(pdf.data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "no-store",
    },
  });
});
