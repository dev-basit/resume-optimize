import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb, nowIso } from "@/lib/database/db";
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
  source_type: BaseResume["sourceType"];
  source_file_name: string;
  content: string;
  active: number;
  created_at: string;
  updated_at: string;
}

function toResume(row: ResumeRow): BaseResume {
  return {
    id: row.id,
    name: row.name,
    stack: row.stack,
    sourceType: row.source_type,
    sourceFileName: row.source_file_name,
    content: row.content,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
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

export function listResumes(options: { activeOnly?: boolean } = {}): BaseResume[] {
  const sql = options.activeOnly
    ? "SELECT * FROM resumes WHERE active = 1 ORDER BY name COLLATE NOCASE"
    : "SELECT * FROM resumes ORDER BY active DESC, name COLLATE NOCASE";
  return (getDb().prepare(sql).all() as unknown as ResumeRow[]).map(toResume);
}

export function getResume(id: string): BaseResume {
  const row = getDb().prepare("SELECT * FROM resumes WHERE id = ?").get(id) as ResumeRow | undefined;
  if (!row) throw notFound("Resume");
  return toResume(row);
}

export function createResume(raw: unknown): BaseResume {
  const input = validate(raw);
  const id = randomUUID();
  const now = nowIso();
  getDb()
    .prepare(
      `INSERT INTO resumes (id, name, stack, source_type, source_file_name, content, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, input.name, input.stack, input.sourceType, input.sourceFileName, input.content, input.active ? 1 : 0, now, now);
  return getResume(id);
}

export function updateResume(id: string, raw: unknown): BaseResume {
  getResume(id); // 404 if missing
  const input = validate(raw);
  getDb()
    .prepare(
      `UPDATE resumes SET name = ?, stack = ?, source_type = ?, source_file_name = ?, content = ?, active = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(input.name, input.stack, input.sourceType, input.sourceFileName, input.content, input.active ? 1 : 0, nowIso(), id);
  return getResume(id);
}

export function deleteResume(id: string): void {
  const result = getDb().prepare("DELETE FROM resumes WHERE id = ?").run(id);
  if (result.changes === 0) throw notFound("Resume");
}
