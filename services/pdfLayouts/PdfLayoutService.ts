import "server-only";
import { getDb, nowIso } from "@/lib/database/db";
import { AppError } from "@/lib/errors";
import type { DocumentType } from "@/types/documents";
import { DOCUMENT_TYPES } from "@/types/documents";

export interface PdfLayoutMeta {
  type: DocumentType;
  fileName: string;
  hasFile: boolean;
  notes: string;
  updatedAt: string | null;
}

interface LayoutRow {
  type: DocumentType;
  file_name: string;
  data: Uint8Array | null;
  notes: string;
  updated_at: string;
}

function toMeta(row: LayoutRow): PdfLayoutMeta {
  return {
    type: row.type,
    fileName: row.file_name,
    hasFile: row.data != null,
    notes: row.notes,
    updatedAt: row.updated_at,
  };
}

export function listLayouts(): PdfLayoutMeta[] {
  const rows = getDb().prepare("SELECT type, file_name, data, notes, updated_at FROM pdf_layouts").all() as unknown as LayoutRow[];
  const byType = new Map(rows.map((r) => [r.type, toMeta(r)]));
  // Always report both slots, even before anything is uploaded.
  return DOCUMENT_TYPES.map(
    (type) => byType.get(type) ?? { type, fileName: "", hasFile: false, notes: "", updatedAt: null },
  );
}

export function getLayout(type: DocumentType): PdfLayoutMeta {
  const row = getDb().prepare("SELECT type, file_name, data, notes, updated_at FROM pdf_layouts WHERE type = ?").get(type) as
    | LayoutRow
    | undefined;
  return row ? toMeta(row) : { type, fileName: "", hasFile: false, notes: "", updatedAt: null };
}

export function getLayoutFile(type: DocumentType): { data: Uint8Array; fileName: string } | null {
  const row = getDb().prepare("SELECT file_name, data FROM pdf_layouts WHERE type = ?").get(type) as
    | { file_name: string; data: Uint8Array | null }
    | undefined;
  if (!row || !row.data) return null;
  return { data: row.data, fileName: row.file_name || `${type}-layout.pdf` };
}

export function saveLayout(type: DocumentType, fileName: string, data: Uint8Array, notes?: string): PdfLayoutMeta {
  if (!data || data.byteLength === 0) throw new AppError("VALIDATION_ERROR", "The uploaded PDF is empty.", 400);
  const now = nowIso();
  getDb()
    .prepare(
      `INSERT INTO pdf_layouts (type, file_name, data, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (type) DO UPDATE SET file_name = excluded.file_name, data = excluded.data,
         notes = excluded.notes, updated_at = excluded.updated_at`,
    )
    .run(type, fileName, data, notes ?? "", now, now);
  return getLayout(type);
}

export function deleteLayout(type: DocumentType): void {
  getDb().prepare("DELETE FROM pdf_layouts WHERE type = ?").run(type);
}
