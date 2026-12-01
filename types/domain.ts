import type { DocumentType } from "./documents";

export interface EngineeringDomain {
  id: string;
  name: string;
  label: string;
  position: number;
  createdAt: string;
  updatedAt: string;
  /** Which base templates have been added for this domain. */
  hasTemplate: Record<DocumentType, boolean>;
}

export interface DomainTemplate {
  id: string;
  domainId: string;
  type: DocumentType;
  /** Parsed base resume / cover letter JSON (schema fixed by the user). */
  content: unknown;
  createdAt: string;
  updatedAt: string;
}
