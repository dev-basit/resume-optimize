/** A tailored document kind, shared by domain templates, PDF layouts and generated docs. */
export type DocumentType = "resume" | "cover_letter";

export const DOCUMENT_TYPES: DocumentType[] = ["resume", "cover_letter"];

export function isDocumentType(value: unknown): value is DocumentType {
  return value === "resume" || value === "cover_letter";
}

export interface GeneratedDocumentStatus {
  type: DocumentType;
  hasJson: boolean;
  hasPdf: boolean;
  fileName: string;
  updatedAt: string | null;
}
