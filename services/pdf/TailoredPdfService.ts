import "server-only";
import { AppError } from "@/lib/errors";
import { parseJson } from "@/lib/jsonValue";
import * as docs from "@/services/processing/GeneratedDocumentRepository";
import type { DocumentType, GeneratedDocumentStatus } from "@/types/documents";
import { generateTailoredPdf } from "./TailoredDocumentPDF";

/** Lowercase, hyphenated token for a file name (empty if nothing usable). */
function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** The candidate's name and professional title from the tailored JSON. */
function nameAndTitle(type: DocumentType, data: unknown): { name: string; title: string } {
  const obj = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  if (type === "resume") {
    const info =
      obj["Personal Info"] && typeof obj["Personal Info"] === "object"
        ? (obj["Personal Info"] as Record<string, unknown>)
        : {};
    return { name: asString(info.name), title: asString(info.title) };
  }
  // Cover letter: name/title live at the top level.
  return { name: asString(obj.Name), title: asString(obj.Title) };
}

/** Download file name: <name>-<title>-<resume|cover-letter>.pdf, from the tailored JSON. */
function fileNameFor(type: DocumentType, data: unknown): string {
  const { name, title } = nameAndTitle(type, data);
  const kind = type === "resume" ? "resume" : "cover-letter";
  const base = [slug(name), slug(title)].filter(Boolean).join("-") || "application";
  return `${base}-${kind}.pdf`;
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
  const data = parseJson(jsonText);
  const pdf = await generateTailoredPdf(type, data);
  const fileName = fileNameFor(type, data);
  await docs.savePdf(processingId, type, new Uint8Array(pdf), fileName);
  return docs.getStatus(processingId, type);
}
