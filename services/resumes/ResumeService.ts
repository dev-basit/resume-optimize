import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { nowIso, prisma } from "@/lib/database/prisma";
import { AppError, notFound } from "@/lib/errors";
import { MAX_RESUME_CHARS, MIN_RESUME_CHARS, normalizeText, sanitizeFileName } from "@/lib/validation";
import type { BaseResume, BaseResumeInput } from "@/types/resume";

/**
 * Base resume library. Each record is independent: creating or updating one
 * resume never touches another. Text extraction from uploaded files reuses the
 * existing parser (POST /api/resume/parse); this service stores the result.
 */

interface ResumeRow {
  id: string;
  name: string;
  stack: string;
  sourceType: string;
  sourceFileName: string;
  content: string;
  active: number;
  createdAt: string;
  updatedAt: string;
}

function toResume(row: ResumeRow): BaseResume {
  return {
    id: row.id,
    name: row.name,
    stack: row.stack,
    sourceType: row.sourceType as BaseResume["sourceType"],
    sourceFileName: row.sourceFileName,
    content: row.content,
    active: row.active === 1,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const ResumeInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120, "Name is too long (max 120 characters)."),
  stack: z.string().trim().max(120, "Stack label is too long (max 120 characters).").default(""),
  sourceType: z.enum(["pdf", "docx", "txt", "paste"]).default("paste"),
  sourceFileName: z.string().default(""),
  content: z
    .string()
    .transform(normalizeText)
    .pipe(
      z
        .string()
        .min(MIN_RESUME_CHARS, `Resume text looks incomplete (minimum ${MIN_RESUME_CHARS} characters).`)
        .max(MAX_RESUME_CHARS, `Resume text is too long (maximum ${MAX_RESUME_CHARS.toLocaleString("en-US")} characters).`),
    ),
  active: z.boolean().default(true),
});

function validate(raw: unknown): BaseResumeInput {
  const parsed = ResumeInputSchema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
    throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid resume.", 400, fields);
  }
  const input = parsed.data;
  return {
    ...input,
    sourceFileName: input.sourceType === "paste" ? "" : sanitizeFileName(input.sourceFileName),
  };
}

const byName = (a: BaseResume, b: BaseResume) => a.name.toLowerCase().localeCompare(b.name.toLowerCase());

export async function listResumes(options: { activeOnly?: boolean } = {}): Promise<BaseResume[]> {
  const rows = await prisma.resume.findMany(options.activeOnly ? { where: { active: 1 } } : undefined);
  const resumes = rows.map(toResume);
  // Preserve the original ordering: active first (when listing all), then name (case-insensitive).
  resumes.sort(options.activeOnly ? byName : (a, b) => Number(b.active) - Number(a.active) || byName(a, b));
  return resumes;
}

export async function getResume(id: string): Promise<BaseResume> {
  const row = await prisma.resume.findUnique({ where: { id } });
  if (!row) throw notFound("Resume");
  return toResume(row);
}

export async function createResume(raw: unknown): Promise<BaseResume> {
  const input = validate(raw);
  const now = nowIso();
  const created = await prisma.resume.create({
    data: {
      id: randomUUID(),
      name: input.name,
      stack: input.stack,
      sourceType: input.sourceType,
      sourceFileName: input.sourceFileName,
      content: input.content,
      active: input.active ? 1 : 0,
      createdAt: now,
      updatedAt: now,
    },
  });
  return toResume(created);
}

export async function updateResume(id: string, raw: unknown): Promise<BaseResume> {
  await getResume(id); // 404 if missing
  const input = validate(raw);
  const updated = await prisma.resume.update({
    where: { id },
    data: {
      name: input.name,
      stack: input.stack,
      sourceType: input.sourceType,
      sourceFileName: input.sourceFileName,
      content: input.content,
      active: input.active ? 1 : 0,
      updatedAt: nowIso(),
    },
  });
  return toResume(updated);
}

export async function deleteResume(id: string): Promise<void> {
  const result = await prisma.resume.deleteMany({ where: { id } });
  if (result.count === 0) throw notFound("Resume");
}
