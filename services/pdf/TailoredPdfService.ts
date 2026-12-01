import "server-only";
import { AppError } from "@/lib/errors";
import { parseJson } from "@/lib/jsonValue";
import * as docs from "@/services/processing/GeneratedDocumentRepository";
import { getRun } from "@/services/processing/ProcessingRepository";
import type { DocumentType, GeneratedDocumentStatus } from "@/types/documents";
import { generateTailoredPdf } from "./TailoredDocumentPDF";

function slug(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "document"
  );
}

async function fileNameFor(processingId: string, type: DocumentType): Promise<string> {
  let base = "application";
  try {
    base = slug((await getRun(processingId)).jobTitle || "application");
  } catch {
    // run not found: fall back to a generic name
  }
  return `${base}-${type === "resume" ? "Resume" : "Cover-Letter"}.pdf`;
}

/**
 * Part B: render the stored tailored JSON to a PDF through the NPM package and
 * store it for display/download. The JSON is passed to the component unchanged.
 */
export async function renderAndStorePdf(processingId: string, type: DocumentType): Promise<GeneratedDocumentStatus> {
  const jsonText = await docs.getTailoredJson(processingId, type);
  if (!jsonText || jsonText === "{}") {
    const label = type === "resume" ? "resume" : "cover letter";
    throw new AppError("NO_TAILORED_JSON", `The tailored ${label} has not been generated yet.`, 409);
  }
  const pdf = await generateTailoredPdf(type, parseJson(jsonText));
  const fileName = await fileNameFor(processingId, type);
  await docs.savePdf(processingId, type, new Uint8Array(pdf), fileName);
  return docs.getStatus(processingId, type);
}
