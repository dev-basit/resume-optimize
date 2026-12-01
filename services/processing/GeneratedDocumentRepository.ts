import "server-only";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getDb, nowIso } from "@/lib/database/db";
import type { DocumentType, GeneratedDocumentStatus } from "@/types/documents";
import { DOCUMENT_TYPES } from "@/types/documents";

/**
 * Per-run storage for the tailored resume / cover letter JSON (Part A) and the
 * rendered PDF (Part B). The JSON is written by the pipeline step's persist()
 * inside its transaction; the PDF is rendered on demand and saved separately.
 */

interface DocRow {
  tailored_json: string;
  pdf_data: Uint8Array | null;
  pdf_file_name: string;
  updated_at: string;
}

/** Write the tailored JSON for a run (idempotent). Clears any stale PDF. */
export function upsertTailoredJson(db: DatabaseSync, processingId: string, type: DocumentType, jsonText: string): void {
  const now = nowIso();
  db.prepare(
    `INSERT INTO job_generated_documents (id, processing_id, type, tailored_json, pdf_data, pdf_file_name, created_at, updated_at)
     VALUES (?, ?, ?, ?, NULL, '', ?, ?)
     ON CONFLICT (processing_id, type) DO UPDATE SET tailored_json = excluded.tailored_json,
       pdf_data = NULL, pdf_file_name = '', updated_at = excluded.updated_at`,
  ).run(randomUUID(), processingId, type, jsonText, now, now);
}

/** The stored tailored JSON text for a run + type, or null. */
export function getTailoredJson(processingId: string, type: DocumentType): string | null {
  const row = getDb()
    .prepare("SELECT tailored_json FROM job_generated_documents WHERE processing_id = ? AND type = ?")
    .get(processingId, type) as { tailored_json: string } | undefined;
  return row ? row.tailored_json : null;
}

export function savePdf(processingId: string, type: DocumentType, data: Uint8Array, fileName: string): void {
  const result = getDb()
    .prepare("UPDATE job_generated_documents SET pdf_data = ?, pdf_file_name = ?, updated_at = ? WHERE processing_id = ? AND type = ?")
    .run(data, fileName, nowIso(), processingId, type);
  if (result.changes === 0) {
    // No JSON row yet: create one so the PDF can be stored.
    getDb()
      .prepare(
        `INSERT INTO job_generated_documents (id, processing_id, type, tailored_json, pdf_data, pdf_file_name, created_at, updated_at)
         VALUES (?, ?, ?, '{}', ?, ?, ?, ?)`,
      )
      .run(randomUUID(), processingId, type, data, fileName, nowIso(), nowIso());
  }
}

export function getPdf(processingId: string, type: DocumentType): { data: Uint8Array; fileName: string } | null {
  const row = getDb()
    .prepare("SELECT pdf_data, pdf_file_name FROM job_generated_documents WHERE processing_id = ? AND type = ?")
    .get(processingId, type) as { pdf_data: Uint8Array | null; pdf_file_name: string } | undefined;
  if (!row || !row.pdf_data) return null;
  return { data: row.pdf_data, fileName: row.pdf_file_name || `${type}.pdf` };
}

export function getStatus(processingId: string, type: DocumentType): GeneratedDocumentStatus {
  const row = getDb()
    .prepare("SELECT tailored_json, pdf_data, pdf_file_name, updated_at FROM job_generated_documents WHERE processing_id = ? AND type = ?")
    .get(processingId, type) as DocRow | undefined;
  if (!row) return { type, hasJson: false, hasPdf: false, fileName: "", updatedAt: null };
  return {
    type,
    hasJson: row.tailored_json != null && row.tailored_json !== "" && row.tailored_json !== "{}",
    hasPdf: row.pdf_data != null,
    fileName: row.pdf_file_name,
    updatedAt: row.updated_at,
  };
}

export function listStatuses(processingId: string): GeneratedDocumentStatus[] {
  return DOCUMENT_TYPES.map((type) => getStatus(processingId, type));
}
