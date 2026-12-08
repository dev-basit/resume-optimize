import "server-only";
import { prisma } from "@/lib/database/prisma";
import { AppError } from "@/lib/errors";
import { parseJson } from "@/lib/jsonValue";
import * as docs from "@/services/processing/GeneratedDocumentRepository";
import type { DocumentType, GeneratedDocumentStatus } from "@/types/documents";
import { generateTailoredPdf } from "./TailoredDocumentPDF";

/**
 * Capitalized, space-separated words for a file name part (empty if nothing
 * usable). Strips characters unsafe in file names; the first letter of each word
 * is upper-cased while the rest is kept (so acronyms like "AI"/"ERP" survive).
 */
function titleCaseWords(value: string): string {
  return value
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ")
    .slice(0, 80);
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

/** Download file name: "<Name> - <Resume|Cover-Letter> - <Title>.pdf", from the tailored JSON. */
function fileNameFor(type: DocumentType, data: unknown): string {
  const { name, title } = nameAndTitle(type, data);
  const kind = type === "resume" ? "Resume" : "Cover-Letter";
  const parts = [titleCaseWords(name), kind, titleCaseWords(title)].filter(Boolean);
  return `${parts.join(" - ")}.pdf`;
}

/**
 * Title inputs for the cover letter PDF: the professional title from the tailored
 * resume JSON (used in both header and footer) and the original job title entered
 * for the run (used in the subject line). Either may be empty if unavailable, in
 * which case the renderer keeps the cover letter JSON's own values.
 */
async function coverLetterTitles(processingId: string): Promise<{ title: string; subject: string }> {
  const resumeJson = await docs.getTailoredJson(processingId, "resume");
  const title = resumeJson && resumeJson !== "{}" ? nameAndTitle("resume", parseJson(resumeJson)).title : "";
  const run = await prisma.processingRun.findUnique({ where: { id: processingId }, select: { jobTitle: true } });
  return { title, subject: asString(run?.jobTitle) };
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
  // For the cover letter, the professional title (header + footer) comes from the
  // tailored resume JSON, and the subject line from the original JD job title.
  const coverLetter = type === "cover_letter" ? await coverLetterTitles(processingId) : undefined;
  const pdf = await generateTailoredPdf(type, data, coverLetter);
  const fileName = fileNameFor(type, data);
  await docs.savePdf(processingId, type, new Uint8Array(pdf), fileName);
  return docs.getStatus(processingId, type);
}
