import "server-only";
import { randomUUID } from "node:crypto";
import { isUniqueViolation, nowIso, prisma } from "@/lib/database/prisma";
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
  createdAt: string;
  updatedAt: string;
}

interface TemplateRow {
  id: string;
  domainId: string;
  type: string;
  contentJson: string;
  createdAt: string;
  updatedAt: string;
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
    domainId: row.domainId,
    type: row.type as DocumentType,
    content: parseJson(row.contentJson),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toDomain(row: DomainRow, hasTemplate: Record<DocumentType, boolean>): EngineeringDomain {
  return { id: row.id, name: row.name, label: row.label, position: row.position, createdAt: row.createdAt, updatedAt: row.updatedAt, hasTemplate };
}

async function templateFlags(domainId: string): Promise<Record<DocumentType, boolean>> {
  const rows = await prisma.domainTemplate.findMany({ where: { domainId }, select: { type: true } });
  const present = new Set(rows.map((r) => r.type));
  return { resume: present.has("resume"), cover_letter: present.has("cover_letter") };
}

export async function listDomains(): Promise<EngineeringDomain[]> {
  const [domains, templates] = await Promise.all([
    prisma.engineeringDomain.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }] }),
    prisma.domainTemplate.findMany({ select: { domainId: true, type: true } }),
  ]);
  const flags = new Map<string, Record<DocumentType, boolean>>();
  for (const d of domains) flags.set(d.id, { resume: false, cover_letter: false });
  for (const t of templates) {
    const f = flags.get(t.domainId);
    if (f && (t.type === "resume" || t.type === "cover_letter")) f[t.type] = true;
  }
  return domains.map((d) => toDomain(d, flags.get(d.id) ?? { resume: false, cover_letter: false }));
}

export async function getDomain(id: string): Promise<EngineeringDomain> {
  const row = await prisma.engineeringDomain.findUnique({ where: { id } });
  if (!row) throw notFound("Engineering domain");
  return toDomain(row, await templateFlags(id));
}

function validateName(raw: unknown): string {
  const name = normalizeDomainKey(typeof raw === "string" ? raw : "");
  if (!name) throw new AppError("VALIDATION_ERROR", "Enter a domain name.", 400, { name: "Enter a domain name." });
  if (name.length > 80) throw new AppError("VALIDATION_ERROR", "Domain name is too long.", 400, { name: "Too long." });
  return name;
}

export async function createDomain(raw: unknown): Promise<EngineeringDomain> {
  const input = (raw ?? {}) as Record<string, unknown>;
  const name = validateName(input.name);
  const label = typeof input.label === "string" && input.label.trim() ? input.label.trim() : humanize(name);
  const now = nowIso();
  const { _max } = await prisma.engineeringDomain.aggregate({ _max: { position: true } });
  try {
    const created = await prisma.engineeringDomain.create({
      data: { id: randomUUID(), name, label, position: (_max.position ?? -1) + 1, createdAt: now, updatedAt: now },
    });
    return toDomain(created, { resume: false, cover_letter: false });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("CONFLICT", `A domain named “${name}” already exists.`, 409, { name: "Already exists." });
    }
    throw error;
  }
}

export async function updateDomain(id: string, raw: unknown): Promise<EngineeringDomain> {
  const existing = await getDomain(id);
  const input = (raw ?? {}) as Record<string, unknown>;
  const name = input.name === undefined ? existing.name : validateName(input.name);
  const label = input.label === undefined ? existing.label : String(input.label).trim() || humanize(name);
  try {
    await prisma.engineeringDomain.update({ where: { id }, data: { name, label, updatedAt: nowIso() } });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("CONFLICT", `A domain named “${name}” already exists.`, 409, { name: "Already exists." });
    }
    throw error;
  }
  return getDomain(id);
}

export async function deleteDomain(id: string): Promise<void> {
  const result = await prisma.engineeringDomain.deleteMany({ where: { id } });
  if (result.count === 0) throw notFound("Engineering domain");
}

export async function getTemplate(domainId: string, type: DocumentType): Promise<DomainTemplate | null> {
  const row = await prisma.domainTemplate.findUnique({ where: { domainId_type: { domainId, type } } });
  return row ? toTemplate(row) : null;
}

export async function listTemplates(domainId: string): Promise<DomainTemplate[]> {
  const rows = await prisma.domainTemplate.findMany({ where: { domainId } });
  return rows.map(toTemplate);
}

export async function upsertTemplate(domainId: string, typeRaw: unknown, contentRaw: unknown): Promise<DomainTemplate> {
  await getDomain(domainId); // ensure the domain exists
  if (!isDocumentType(typeRaw)) throw new AppError("VALIDATION_ERROR", "type must be 'resume' or 'cover_letter'.", 400);
  const content = normalizeJsonText(contentRaw, "content");
  if (content.length > MAX_JSON_CHARS) throw new AppError("VALIDATION_ERROR", "Template JSON is too large.", 400);
  const now = nowIso();
  const row = await prisma.domainTemplate.upsert({
    where: { domainId_type: { domainId, type: typeRaw } },
    create: { id: randomUUID(), domainId, type: typeRaw, contentJson: content, createdAt: now, updatedAt: now },
    update: { contentJson: content, updatedAt: now },
  });
  return toTemplate(row);
}

export async function deleteTemplate(domainId: string, type: DocumentType): Promise<void> {
  await prisma.domainTemplate.deleteMany({ where: { domainId, type } });
}

/**
 * Resolve the base template for a domain *value* (as produced by Step 2's
 * engineering_domain) and a type. Matching is done on the normalized key so
 * "Full Stack Engineering" and "full_stack_engineering" resolve to the same
 * domain. Returns the raw stored JSON text, or null if none is configured.
 */
export async function resolveTemplateJson(domainValue: string, type: DocumentType): Promise<{ domainName: string; json: string } | null> {
  const key = normalizeDomainKey(domainValue);
  if (!key) return null;
  const rows = await prisma.engineeringDomain.findMany({ select: { id: true, name: true } });
  const match = rows.find((r) => normalizeDomainKey(r.name) === key);
  if (!match) return null;
  const row = await prisma.domainTemplate.findUnique({
    where: { domainId_type: { domainId: match.id, type } },
    select: { contentJson: true },
  });
  if (!row) return null;
  return { domainName: match.name, json: row.contentJson };
}
