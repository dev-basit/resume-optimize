import "server-only";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getDb, nowIso } from "@/lib/database/db";
import type { JobResults } from "@/types/processing";
import {
  StackClassificationContract,
  ToolsExtractionContract,
  dedupeNamed,
  normalizeStackName,
  parseExperienceYears,
} from "./contracts";

/**
 * Structured results saved against a job (processing run). Writers are called
 * inside the step-completion transaction and replace the step's previous
 * records, so retries never create duplicates.
 */

export function saveExtractedTools(db: DatabaseSync, processingId: string, output: unknown): void {
  const { job_extracted_tools } = ToolsExtractionContract.parse(output);
  const tools = dedupeNamed(job_extracted_tools);
  const now = nowIso();
  db.prepare("DELETE FROM job_extracted_tools WHERE processing_id = ?").run(processingId);
  const insert = db.prepare(
    "INSERT INTO job_extracted_tools (id, processing_id, name, score, position, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  );
  tools.forEach((tool, position) => insert.run(randomUUID(), processingId, tool.name, tool.score, position, now));
}

/** Base resume ids by normalized stack label (active and most recently updated first). */
function resumesByStack(db: DatabaseSync): Map<string, string> {
  const rows = db
    .prepare("SELECT id, stack FROM resumes WHERE stack <> '' ORDER BY active DESC, updated_at DESC")
    .all() as { id: string; stack: string }[];
  const map = new Map<string, string>();
  for (const row of rows) {
    const key = normalizeStackName(row.stack);
    if (key && !map.has(key)) map.set(key, row.id);
  }
  return map;
}

export function saveStackClassification(db: DatabaseSync, processingId: string, output: unknown): void {
  const parsed = StackClassificationContract.parse(output);
  const stacks = dedupeNamed(parsed.resume_stack);
  const experienceYears = parseExperienceYears(parsed.experience_years);
  const resumeIds = resumesByStack(db);
  const now = nowIso();

  db.prepare("DELETE FROM job_resume_stacks WHERE processing_id = ?").run(processingId);
  const insert = db.prepare(
    `INSERT INTO job_resume_stacks (id, processing_id, stack_name, score, position, resume_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  stacks.forEach((stack, position) =>
    insert.run(randomUUID(), processingId, stack.name, stack.score, position, resumeIds.get(normalizeStackName(stack.name)) ?? null, now),
  );
  db.prepare("UPDATE processing_runs SET experience_years = ?, updated_at = ? WHERE id = ?").run(experienceYears, now, processingId);
}

/** Structured results for a job, for display and later processing steps. */
export function getJobResults(processingId: string): JobResults {
  const db = getDb();
  const tools = db
    .prepare("SELECT name, score FROM job_extracted_tools WHERE processing_id = ? ORDER BY position")
    .all(processingId) as { name: string; score: number }[];
  const stacks = db
    .prepare(
      `SELECT s.stack_name AS name, s.score, s.resume_id AS resumeId, r.name AS resumeName
       FROM job_resume_stacks s LEFT JOIN resumes r ON r.id = s.resume_id
       WHERE s.processing_id = ? ORDER BY s.position`,
    )
    .all(processingId) as { name: string; score: number; resumeId: string | null; resumeName: string | null }[];
  const run = db.prepare("SELECT experience_years FROM processing_runs WHERE id = ?").get(processingId) as
    | { experience_years: number }
    | undefined;
  return {
    tools: tools.map((t) => ({ name: t.name, score: t.score })),
    resumeStacks: stacks.map((s) => ({ name: s.name, score: s.score, resumeId: s.resumeId, resumeName: s.resumeName })),
    experienceYears: run?.experience_years ?? 0,
  };
}
