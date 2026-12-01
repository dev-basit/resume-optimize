import "server-only";
import { randomUUID } from "node:crypto";
import { getDb, nowIso } from "@/lib/database/db";
import { AppError, notFound } from "@/lib/errors";
import { normalizeJsonText, parseJson } from "@/lib/jsonValue";
import type { DocumentType } from "@/types/documents";
import { isDocumentType } from "@/types/documents";
import type { DomainTemplate, EngineeringDomain } from "@/types/domain";

interface DomainRow {
  id: string;
  name: string;
  label: string;
  position: number;
  created_at: string;
  updated_at: string;
}

interface TemplateRow {
  id: string;
  domain_id: string;
  type: DocumentType;
  content_json: string;
  created_at: string;
  updated_at: string;
}

const MAX_JSON_CHARS = 500_000;

/** Reduce a domain name/value to a stable match key, e.g. "Full-Stack Eng." -> "full_stack_eng". */
export function normalizeDomainKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function humanize(name: string): string {
  return name
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function toTemplate(row: TemplateRow): DomainTemplate {
  return {
    id: row.id,
    domainId: row.domain_id,
    type: row.type,
    content: parseJson(row.content_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function templateFlags(domainId: string): Record<DocumentType, boolean> {
  const rows = getDb().prepare("SELECT type FROM domain_templates WHERE domain_id = ?").all(domainId) as { type: DocumentType }[];
  const present = new Set(rows.map((r) => r.type));
  return { resume: present.has("resume"), cover_letter: present.has("cover_letter") };
}

function toDomain(row: DomainRow): EngineeringDomain {
  return {
    id: row.id,
    name: row.name,
    label: row.label,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    hasTemplate: templateFlags(row.id),
  };
}

export function listDomains(): EngineeringDomain[] {
  const rows = getDb()
    .prepare("SELECT * FROM engineering_domains ORDER BY position, name COLLATE NOCASE")
    .all() as unknown as DomainRow[];
  return rows.map(toDomain);
}

export function getDomain(id: string): EngineeringDomain {
  const row = getDb().prepare("SELECT * FROM engineering_domains WHERE id = ?").get(id) as DomainRow | undefined;
  if (!row) throw notFound("Engineering domain");
  return toDomain(row);
}

function validateName(raw: unknown): string {
  const name = normalizeDomainKey(typeof raw === "string" ? raw : "");
  if (!name) throw new AppError("VALIDATION_ERROR", "Enter a domain name.", 400, { name: "Enter a domain name." });
  if (name.length > 80) throw new AppError("VALIDATION_ERROR", "Domain name is too long.", 400, { name: "Too long." });
  return name;
}

export function createDomain(raw: unknown): EngineeringDomain {
  const input = (raw ?? {}) as Record<string, unknown>;
  const name = validateName(input.name);
  const label = typeof input.label === "string" && input.label.trim() ? input.label.trim() : humanize(name);
  const id = randomUUID();
  const now = nowIso();
  const { max } = getDb().prepare("SELECT COALESCE(MAX(position), -1) AS max FROM engineering_domains").get() as { max: number };
  try {
    getDb()
      .prepare("INSERT INTO engineering_domains (id, name, label, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, name, label, max + 1, now, now);
  } catch (error) {
    if (error instanceof Error && /UNIQUE/i.test(error.message)) {
      throw new AppError("CONFLICT", `A domain named “${name}” already exists.`, 409, { name: "Already exists." });
    }
    throw error;
  }
  return getDomain(id);
}

export function updateDomain(id: string, raw: unknown): EngineeringDomain {
  const existing = getDomain(id);
  const input = (raw ?? {}) as Record<string, unknown>;
  const name = input.name === undefined ? existing.name : validateName(input.name);
  const label = input.label === undefined ? existing.label : String(input.label).trim() || humanize(name);
  try {
    getDb()
      .prepare("UPDATE engineering_domains SET name = ?, label = ?, updated_at = ? WHERE id = ?")
      .run(name, label, nowIso(), id);
  } catch (error) {
    if (error instanceof Error && /UNIQUE/i.test(error.message)) {
      throw new AppError("CONFLICT", `A domain named “${name}” already exists.`, 409, { name: "Already exists." });
    }
    throw error;
  }
  return getDomain(id);
}

export function deleteDomain(id: string): void {
  const result = getDb().prepare("DELETE FROM engineering_domains WHERE id = ?").run(id);
  if (result.changes === 0) throw notFound("Engineering domain");
}

export function getTemplate(domainId: string, type: DocumentType): DomainTemplate | null {
  const row = getDb()
    .prepare("SELECT * FROM domain_templates WHERE domain_id = ? AND type = ?")
    .get(domainId, type) as TemplateRow | undefined;
  return row ? toTemplate(row) : null;
}

export function listTemplates(domainId: string): DomainTemplate[] {
  const rows = getDb().prepare("SELECT * FROM domain_templates WHERE domain_id = ?").all(domainId) as unknown as TemplateRow[];
  return rows.map(toTemplate);
}

export function upsertTemplate(domainId: string, typeRaw: unknown, contentRaw: unknown): DomainTemplate {
  getDomain(domainId); // ensure the domain exists
  if (!isDocumentType(typeRaw)) throw new AppError("VALIDATION_ERROR", "type must be 'resume' or 'cover_letter'.", 400);
  const content = normalizeJsonText(contentRaw, "content");
  if (content.length > MAX_JSON_CHARS) throw new AppError("VALIDATION_ERROR", "Template JSON is too large.", 400);
  const now = nowIso();
  getDb()
    .prepare(
      `INSERT INTO domain_templates (id, domain_id, type, content_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (domain_id, type) DO UPDATE SET content_json = excluded.content_json, updated_at = excluded.updated_at`,
    )
    .run(randomUUID(), domainId, typeRaw, content, now, now);
  return getTemplate(domainId, typeRaw)!;
}

export function deleteTemplate(domainId: string, type: DocumentType): void {
  getDb().prepare("DELETE FROM domain_templates WHERE domain_id = ? AND type = ?").run(domainId, type);
}

/**
 * Resolve the base template for a domain *value* (as produced by Step 2's
 * engineering_domain) and a type. Matching is done on the normalized key so
 * "Full Stack Engineering" and "full_stack_engineering" resolve to the same
 * domain. Returns the raw stored JSON text, or null if none is configured.
 */
export function resolveTemplateJson(domainValue: string, type: DocumentType): { domainName: string; json: string } | null {
  const key = normalizeDomainKey(domainValue);
  if (!key) return null;
  const rows = getDb().prepare("SELECT id, name FROM engineering_domains").all() as { id: string; name: string }[];
  const match = rows.find((r) => normalizeDomainKey(r.name) === key);
  if (!match) return null;
  const row = getDb()
    .prepare("SELECT content_json FROM domain_templates WHERE domain_id = ? AND type = ?")
    .get(match.id, type) as { content_json: string } | undefined;
  if (!row) return null;
  return { domainName: match.name, json: row.content_json };
}
