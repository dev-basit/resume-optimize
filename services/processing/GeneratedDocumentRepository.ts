import "server-only";
import { randomUUID } from "node:crypto";
import { type Db, nowIso, prisma } from "@/lib/database/prisma";
import type { DocumentType, GeneratedDocumentStatus } from "@/types/documents";
import { DOCUMENT_TYPES } from "@/types/documents";

/**
 * Per-run storage for the tailored resume / cover letter JSON (Part A) and the
 * rendered PDF (Part B). The JSON is written by the pipeline step's persist()
 * inside its transaction; the PDF is rendered on demand and saved separately.
 */

/** Write the tailored JSON for a run (idempotent). Clears any stale PDF. */
export async function upsertTailoredJson(db: Db, processingId: string, type: DocumentType, jsonText: string): Promise<void> {
  const now = nowIso();
  await db.jobGeneratedDocument.upsert({
    where: { processingId_type: { processingId, type } },
    create: { id: randomUUID(), processingId, type, tailoredJson: jsonText, createdAt: now, updatedAt: now },
    update: { tailoredJson: jsonText, pdfData: null, pdfFileName: "", updatedAt: now },
  });
}

/** The stored tailored JSON text for a run + type, or null. */
export async function getTailoredJson(processingId: string, type: DocumentType): Promise<string | null> {
  const row = await prisma.jobGeneratedDocument.findUnique({
    where: { processingId_type: { processingId, type } },
    select: { tailoredJson: true },
  });
  return row ? row.tailoredJson : null;
}

export async function savePdf(processingId: string, type: DocumentType, data: Uint8Array, fileName: string): Promise<void> {
  const bytes = data as Uint8Array<ArrayBuffer>;
  const now = nowIso();
  await prisma.jobGeneratedDocument.upsert({
    where: { processingId_type: { processingId, type } },
    create: { id: randomUUID(), processingId, type, tailoredJson: "{}", pdfData: bytes, pdfFileName: fileName, createdAt: now, updatedAt: now },
    update: { pdfData: bytes, pdfFileName: fileName, updatedAt: now },
  });
}

export async function getPdf(processingId: string, type: DocumentType): Promise<{ data: Uint8Array; fileName: string } | null> {
  const row = await prisma.jobGeneratedDocument.findUnique({
    where: { processingId_type: { processingId, type } },
    select: { pdfData: true, pdfFileName: true },
  });
  if (!row || !row.pdfData) return null;
  return { data: row.pdfData, fileName: row.pdfFileName || `${type}.pdf` };
}

export async function getStatus(processingId: string, type: DocumentType): Promise<GeneratedDocumentStatus> {
  const row = await prisma.jobGeneratedDocument.findUnique({
    where: { processingId_type: { processingId, type } },
    select: { tailoredJson: true, pdfData: true, pdfFileName: true, updatedAt: true },
  });
  if (!row) return { type, hasJson: false, hasPdf: false, fileName: "", updatedAt: null };
  return {
    type,
    hasJson: row.tailoredJson != null && row.tailoredJson !== "" && row.tailoredJson !== "{}",
    hasPdf: row.pdfData != null,
    fileName: row.pdfFileName,
    updatedAt: row.updatedAt,
  };
}

export async function listStatuses(processingId: string): Promise<GeneratedDocumentStatus[]> {
  return Promise.all(DOCUMENT_TYPES.map((type) => getStatus(processingId, type)));
}
