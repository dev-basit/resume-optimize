import { requireProfile } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";
import { listLayouts } from "@/services/pdfLayouts/PdfLayoutService";

export const GET = handle("api/pdf-layouts", async () => {
  await requireProfile();
  return json({ layouts: await listLayouts() });
});
