import "server-only";
import { nowIso, prisma } from "@/lib/database/prisma";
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
  type: string;
  fileName: string;
  data: Uint8Array | null;
  notes: string;
  updatedAt: string;
}

function toMeta(row: LayoutRow): PdfLayoutMeta {
  return {
    type: row.type as DocumentType,
    fileName: row.fileName,
    hasFile: row.data != null,
    notes: row.notes,
    updatedAt: row.updatedAt,
  };
}

export async function listLayouts(): Promise<PdfLayoutMeta[]> {
  const rows = await prisma.pdfLayout.findMany();
  const byType = new Map(rows.map((r) => [r.type, toMeta(r)]));
  // Always report both slots, even before anything is uploaded.
  return DOCUMENT_TYPES.map(
    (type) => byType.get(type) ?? { type, fileName: "", hasFile: false, notes: "", updatedAt: null },
  );
}

export async function getLayout(type: DocumentType): Promise<PdfLayoutMeta> {
  const row = await prisma.pdfLayout.findUnique({ where: { type } });
  return row ? toMeta(row) : { type, fileName: "", hasFile: false, notes: "", updatedAt: null };
}

export async function getLayoutFile(type: DocumentType): Promise<{ data: Uint8Array; fileName: string } | null> {
  const row = await prisma.pdfLayout.findUnique({ where: { type }, select: { fileName: true, data: true } });
  if (!row || !row.data) return null;
  return { data: row.data, fileName: row.fileName || `${type}-layout.pdf` };
}

export async function saveLayout(type: DocumentType, fileName: string, data: Uint8Array, notes?: string): Promise<PdfLayoutMeta> {
  if (!data || data.byteLength === 0) throw new AppError("VALIDATION_ERROR", "The uploaded PDF is empty.", 400);
  const bytes = data as Uint8Array<ArrayBuffer>;
  const now = nowIso();
  const row = await prisma.pdfLayout.upsert({
    where: { type },
    create: { type, fileName, data: bytes, notes: notes ?? "", createdAt: now, updatedAt: now },
    update: { fileName, data: bytes, notes: notes ?? "", updatedAt: now },
  });
  return toMeta(row);
}

export async function deleteLayout(type: DocumentType): Promise<void> {
  await prisma.pdfLayout.deleteMany({ where: { type } });
}
