import "server-only";
import { randomUUID } from "node:crypto";
import { getDb, nowIso, transaction } from "@/lib/database/db";
import { notFound } from "@/lib/errors";
import type { ProcessingRun, ProcessingRunSummary, StepRun } from "@/types/processing";
import type { PromptSnapshot } from "@/types/prompt";
import { getJobResults } from "./JobResultsRepository";
import { getStep } from "./registry";

/** Persistence for processing runs and their step executions. */

/** A run with no progress for this long is considered interrupted (e.g. server restart). */
const STALE_AFTER_MS = 15 * 60_000;

interface RunRow {
  id: string;
  job_title: string;
  job_description: string;
  job_url: string;
  profile_id: string | null;
  jd_hash: string;
  status: ProcessingRun["status"];
  current_step: string | null;
  selected_resume_id: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

interface StepRow {
  id: string;
  processing_id: string;
  step_id: string;
  step_order: number;
  status: StepRun["status"];
  input_snapshot: string | null;
  prompt_snapshot: string | null;
  raw_response: string | null;
  output: string | null;
  error_code: string | null;
  error_message: string | null;
  error_details: string | null;
  started_at: string | null;
  completed_at: string | null;
}

const parse = (json: string | null): unknown => {
  if (json === null) return null;
  try {
    return JSON.parse(json);
  } catch {
    return json;
  }
};

function toStepRun(row: StepRow): StepRun {
  return {
    id: row.id,
    processingId: row.processing_id,
    stepId: row.step_id,
    stepName: getStep(row.step_id)?.name ?? row.step_id,
    order: row.step_order,
    status: row.status,
    input: parse(row.input_snapshot),
    prompt: parse(row.prompt_snapshot) as PromptSnapshot | null,
    rawResponse: row.raw_response,
    output: parse(row.output),
    error: row.error_code
      ? { code: row.error_code, message: row.error_message ?? "", details: row.error_details }
      : null,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

function jobTitleHint(jd: string): string {
  const line = jd.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return line.length > 90 ? `${line.slice(0, 87)}…` : line;
}

/** Create a run with one pending row per step. Returns null if an identical JD is already being processed. */
export function createRun(
  jobTitle: string,
  jobDescription: string,
  jobUrl: string,
  profileId: string | null,
  jdHash: string,
  steps: { id: string; order: number }[],
): { id: string; duplicateOf: null } | { id: null; duplicateOf: string } {
  return transaction((db) => {
    const staleBefore = new Date(Date.now() - STALE_AFTER_MS).toISOString();
    const active = db
      .prepare(
        "SELECT id FROM processing_runs WHERE jd_hash = ? AND status IN ('pending', 'running') AND updated_at > ? LIMIT 1",
      )
      .get(jdHash, staleBefore) as { id: string } | undefined;
    if (active) return { id: null, duplicateOf: active.id };

    const id = randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO processing_runs (id, job_title, job_description, job_url, profile_id, jd_hash, status, current_step, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'running', ?, ?, ?)`,
    ).run(id, jobTitle, jobDescription, jobUrl, profileId, jdHash, steps[0]?.id ?? null, now, now);
    const insertStep = db.prepare(
      `INSERT INTO step_runs (id, processing_id, step_id, step_order, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
    );
    for (const step of steps) insertStep.run(randomUUID(), id, step.id, step.order, now, now);
    return { id, duplicateOf: null };
  });
}

export function getRun(id: string): ProcessingRun {
  const db = getDb();
  const row = db.prepare("SELECT * FROM processing_runs WHERE id = ?").get(id) as RunRow | undefined;
  if (!row) throw notFound("Processing run");
  const steps = db
    .prepare("SELECT * FROM step_runs WHERE processing_id = ? ORDER BY step_order")
    .all(id) as unknown as StepRow[];
  return {
    id: row.id,
    jobTitle: row.job_title,
    jobDescription: row.job_description,
    jobUrl: row.job_url,
    profileId: row.profile_id,
    status: row.status,
    currentStep: row.current_step,
    selectedResumeId: row.selected_resume_id,
    error: row.error_code ? { code: row.error_code, message: row.error_message ?? "" } : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    steps: steps.map(toStepRun),
    results: getJobResults(id),
  };
}

export function listRuns(limit = 20): ProcessingRunSummary[] {
  const rows = getDb()
    .prepare("SELECT * FROM processing_runs ORDER BY created_at DESC LIMIT ?")
    .all(limit) as unknown as RunRow[];
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    currentStep: r.current_step,
    jobTitleHint: r.job_title || jobTitleHint(r.job_description),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function deleteRun(id: string): void {
  const result = getDb().prepare("DELETE FROM processing_runs WHERE id = ?").run(id);
  if (result.changes === 0) throw notFound("Processing run");
}

export function markRunRunning(id: string, currentStep: string | null) {
  getDb()
    .prepare(
      "UPDATE processing_runs SET status = 'running', current_step = ?, error_code = NULL, error_message = NULL, updated_at = ? WHERE id = ?",
    )
    .run(currentStep, nowIso(), id);
}

export function markRunCompleted(id: string) {
  getDb()
    .prepare("UPDATE processing_runs SET status = 'completed', current_step = NULL, updated_at = ? WHERE id = ?")
    .run(nowIso(), id);
}

export function markRunFailed(id: string, code: string, message: string) {
  getDb()
    .prepare("UPDATE processing_runs SET status = 'failed', error_code = ?, error_message = ?, updated_at = ? WHERE id = ?")
    .run(code, message, nowIso(), id);
}

export function markStepRunning(processingId: string, stepId: string) {
  const now = nowIso();
  transaction((db) => {
    db.prepare(
      `UPDATE step_runs SET status = 'running', started_at = ?, completed_at = NULL, error_code = NULL,
         error_message = NULL, error_details = NULL, updated_at = ? WHERE processing_id = ? AND step_id = ?`,
    ).run(now, now, processingId, stepId);
    db.prepare("UPDATE processing_runs SET current_step = ?, updated_at = ? WHERE id = ?").run(stepId, now, processingId);
  });
}

const json = (value: unknown) => (value === undefined ? null : JSON.stringify(value));

export function markStepCompleted(
  processingId: string,
  stepId: string,
  result: { input: unknown; prompt?: PromptSnapshot; rawResponse?: string; output: unknown },
) {
  const now = nowIso();
  getDb()
    .prepare(
      `UPDATE step_runs SET status = 'completed', input_snapshot = ?, prompt_snapshot = ?, raw_response = ?, output = ?,
         completed_at = ?, updated_at = ? WHERE processing_id = ? AND step_id = ?`,
    )
    .run(json(result.input), json(result.prompt), result.rawResponse ?? null, json(result.output), now, now, processingId, stepId);
}

export function markStepFailed(
  processingId: string,
  stepId: string,
  failure: {
    code: string;
    message: string;
    details?: string | null;
    input?: unknown;
    prompt?: PromptSnapshot;
    rawResponse?: string;
  },
) {
  const now = nowIso();
  getDb()
    .prepare(
      `UPDATE step_runs SET status = 'failed', input_snapshot = COALESCE(?, input_snapshot),
         prompt_snapshot = COALESCE(?, prompt_snapshot), raw_response = ?, output = NULL, error_code = ?, error_message = ?,
         error_details = ?, completed_at = ?, updated_at = ? WHERE processing_id = ? AND step_id = ?`,
    )
    .run(json(failure.input), json(failure.prompt), failure.rawResponse ?? null, failure.code, failure.message, failure.details ?? null, now, now, processingId, stepId);
}

/** Later steps that never ran because an earlier one failed. */
export function markPendingStepsSkipped(processingId: string) {
  getDb()
    .prepare(
      `UPDATE step_runs SET status = 'skipped', error_code = NULL, error_message = NULL, updated_at = ?
       WHERE processing_id = ? AND status = 'pending'`,
    )
    .run(nowIso(), processingId);
}

/** Prepare a failed run for retry: completed steps are kept; failed/skipped ones go back to pending. */
export function resetUnfinishedSteps(processingId: string) {
  getDb()
    .prepare(
      `UPDATE step_runs SET status = 'pending', raw_response = NULL, output = NULL, error_code = NULL, error_message = NULL,
         error_details = NULL, started_at = NULL, completed_at = NULL, updated_at = ?
       WHERE processing_id = ? AND status IN ('failed', 'skipped', 'running', 'pending')`,
    )
    .run(nowIso(), processingId);
}

/** Add rows for steps registered after this run was created (so old runs can be continued). */
export function ensureStepRows(processingId: string, steps: { id: string; order: number }[]) {
  const now = nowIso();
  const insert = getDb().prepare(
    `INSERT OR IGNORE INTO step_runs (id, processing_id, step_id, step_order, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
  );
  for (const step of steps) insert.run(randomUUID(), processingId, step.id, step.order, now, now);
}

/** Runs left "running" by a crash or restart are marked failed so they can be inspected and retried. */
export function recoverStaleRuns() {
  const staleBefore = new Date(Date.now() - STALE_AFTER_MS).toISOString();
  const now = nowIso();
  transaction((db) => {
    const stale = db
      .prepare("SELECT id FROM processing_runs WHERE status IN ('pending', 'running') AND updated_at <= ?")
      .all(staleBefore) as { id: string }[];
    for (const { id } of stale) {
      db.prepare(
        `UPDATE step_runs SET status = 'failed', error_code = 'INTERRUPTED',
           error_message = 'Processing was interrupted (for example by a server restart).', completed_at = ?, updated_at = ?
         WHERE processing_id = ? AND status = 'running'`,
      ).run(now, now, id);
      db.prepare("UPDATE step_runs SET status = 'skipped', updated_at = ? WHERE processing_id = ? AND status = 'pending'").run(now, id);
      db.prepare(
        `UPDATE processing_runs SET status = 'failed', error_code = 'INTERRUPTED',
           error_message = 'Processing was interrupted. Retry to continue from the failed step.', updated_at = ? WHERE id = ?`,
      ).run(now, id);
    }
  });
}
