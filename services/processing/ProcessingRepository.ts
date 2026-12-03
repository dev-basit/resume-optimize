import "server-only";
import { randomUUID } from "node:crypto";
import { type Db, nowIso, prisma, TX_OPTIONS } from "@/lib/database/prisma";
import { notFound } from "@/lib/errors";
import type { ProcessingRun, ProcessingStatus, ProcessingRunSummary, RunViewer, StepRun, StepStatus } from "@/types/processing";
import type { PromptSnapshot } from "@/types/prompt";
import { getJobResults } from "./JobResultsRepository";
import { getStep } from "./registry";

/** Persistence for processing runs and their step executions. */

/** A run with no progress for this long is considered interrupted (e.g. server restart). */
const STALE_AFTER_MS = 15 * 60_000;

interface StepRow {
  id: string;
  processingId: string;
  stepId: string;
  stepOrder: number;
  status: string;
  inputSnapshot: string | null;
  promptSnapshot: string | null;
  rawResponse: string | null;
  output: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  errorDetails: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

const parse = (json: string | null): unknown => {
  if (json === null) return null;
  try {
    return JSON.parse(json);
  } catch {
    return json;
  }
};

const json = (value: unknown) => (value === undefined ? null : JSON.stringify(value));

function toStepRun(row: StepRow): StepRun {
  return {
    id: row.id,
    processingId: row.processingId,
    stepId: row.stepId,
    stepName: getStep(row.stepId)?.name ?? row.stepId,
    order: row.stepOrder,
    status: row.status as StepStatus,
    input: parse(row.inputSnapshot),
    prompt: parse(row.promptSnapshot) as PromptSnapshot | null,
    rawResponse: row.rawResponse,
    output: parse(row.output),
    error: row.errorCode ? { code: row.errorCode, message: row.errorMessage ?? "", details: row.errorDetails } : null,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
  };
}

function jobTitleHint(jd: string): string {
  const line = jd.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return line.length > 90 ? `${line.slice(0, 87)}…` : line;
}

/** Create a run with one pending row per step. Returns null if an identical JD is already being processed. */
export async function createRun(
  jobTitle: string,
  jobDescription: string,
  jobUrl: string,
  profileId: string | null,
  jdHash: string,
  steps: { id: string; order: number }[],
): Promise<{ id: string; duplicateOf: null } | { id: null; duplicateOf: string }> {
  return prisma.$transaction(async (tx) => {
    const staleBefore = new Date(Date.now() - STALE_AFTER_MS).toISOString();
    const active = await tx.processingRun.findFirst({
      where: { jdHash, status: { in: ["pending", "running"] }, updatedAt: { gt: staleBefore } },
      select: { id: true },
    });
    if (active) return { id: null, duplicateOf: active.id };

    const id = randomUUID();
    const now = nowIso();
    await tx.processingRun.create({
      data: {
        id,
        jobTitle,
        jobDescription,
        jobUrl,
        profileId,
        jdHash,
        status: "running",
        currentStep: steps[0]?.id ?? null,
        createdAt: now,
        updatedAt: now,
      },
    });
    if (steps.length) {
      await tx.stepRun.createMany({
        data: steps.map((step) => ({ id: randomUUID(), processingId: id, stepId: step.id, stepOrder: step.order, status: "pending", createdAt: now, updatedAt: now })),
      });
    }
    return { id, duplicateOf: null };
  }, TX_OPTIONS);
}

export async function getRun(id: string): Promise<ProcessingRun> {
  const row = await prisma.processingRun.findUnique({ where: { id }, include: { steps: { orderBy: { stepOrder: "asc" } } } });
  if (!row) throw notFound("Processing run");
  return {
    id: row.id,
    jobTitle: row.jobTitle,
    jobDescription: row.jobDescription,
    jobUrl: row.jobUrl,
    profileId: row.profileId,
    status: row.status as ProcessingStatus,
    currentStep: row.currentStep,
    selectedResumeId: row.selectedResumeId,
    error: row.errorCode ? { code: row.errorCode, message: row.errorMessage ?? "" } : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    steps: row.steps.map(toStepRun),
    results: await getJobResults(id),
  };
}

/** The owner (creating profile) of a run, or null if the run does not exist. */
export async function findRunOwner(id: string): Promise<{ profileId: string | null } | null> {
  return prisma.processingRun.findUnique({ where: { id }, select: { profileId: true } });
}

/**
 * A page of recent runs (newest first). Fetches one extra row to report whether
 * more exist, so the UI can paginate without loading the whole history. Business
 * developers only see runs they created; admins see every user's runs.
 */
export async function listRuns(viewer: RunViewer, limit = 20): Promise<{ runs: ProcessingRunSummary[]; hasMore: boolean }> {
  const take = Math.max(1, limit);
  const where = viewer.role === "admin" ? {} : { profileId: viewer.id };
  const rows = await prisma.processingRun.findMany({ where, orderBy: { createdAt: "desc" }, take: take + 1 });
  const hasMore = rows.length > take;
  const runs = (hasMore ? rows.slice(0, take) : rows).map((r) => ({
    id: r.id,
    status: r.status as ProcessingStatus,
    currentStep: r.currentStep,
    jobTitleHint: r.jobTitle || jobTitleHint(r.jobDescription),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
  return { runs, hasMore };
}

export async function deleteRun(id: string): Promise<void> {
  const result = await prisma.processingRun.deleteMany({ where: { id } });
  if (result.count === 0) throw notFound("Processing run");
}

export async function markRunRunning(id: string, currentStep: string | null): Promise<void> {
  await prisma.processingRun.updateMany({
    where: { id },
    data: { status: "running", currentStep, errorCode: null, errorMessage: null, updatedAt: nowIso() },
  });
}

export async function markRunCompleted(id: string): Promise<void> {
  await prisma.processingRun.updateMany({ where: { id }, data: { status: "completed", currentStep: null, updatedAt: nowIso() } });
}

export async function markRunFailed(id: string, code: string, message: string): Promise<void> {
  await prisma.processingRun.updateMany({ where: { id }, data: { status: "failed", errorCode: code, errorMessage: message, updatedAt: nowIso() } });
}

export async function markStepRunning(processingId: string, stepId: string): Promise<void> {
  const now = nowIso();
  await prisma.$transaction([
    prisma.stepRun.updateMany({
      where: { processingId, stepId },
      data: { status: "running", startedAt: now, completedAt: null, errorCode: null, errorMessage: null, errorDetails: null, updatedAt: now },
    }),
    prisma.processingRun.updateMany({ where: { id: processingId }, data: { currentStep: stepId, updatedAt: now } }),
  ]);
}

export async function markStepCompleted(
  db: Db,
  processingId: string,
  stepId: string,
  result: { input: unknown; prompt?: PromptSnapshot; rawResponse?: string; output: unknown },
): Promise<void> {
  const now = nowIso();
  await db.stepRun.updateMany({
    where: { processingId, stepId },
    data: {
      status: "completed",
      inputSnapshot: json(result.input),
      promptSnapshot: json(result.prompt),
      rawResponse: result.rawResponse ?? null,
      output: json(result.output),
      completedAt: now,
      updatedAt: now,
    },
  });
}

export async function markStepFailed(
  processingId: string,
  stepId: string,
  failure: { code: string; message: string; details?: string | null; input?: unknown; prompt?: PromptSnapshot; rawResponse?: string },
): Promise<void> {
  const now = nowIso();
  // COALESCE parity: only overwrite the input/prompt snapshots when provided.
  const data: Record<string, unknown> = {
    status: "failed",
    rawResponse: failure.rawResponse ?? null,
    output: null,
    errorCode: failure.code,
    errorMessage: failure.message,
    errorDetails: failure.details ?? null,
    completedAt: now,
    updatedAt: now,
  };
  if (failure.input !== undefined) data.inputSnapshot = JSON.stringify(failure.input);
  if (failure.prompt !== undefined) data.promptSnapshot = JSON.stringify(failure.prompt);
  await prisma.stepRun.updateMany({ where: { processingId, stepId }, data });
}

/** Later steps that never ran because an earlier one failed. */
export async function markPendingStepsSkipped(processingId: string): Promise<void> {
  await prisma.stepRun.updateMany({
    where: { processingId, status: "pending" },
    data: { status: "skipped", errorCode: null, errorMessage: null, updatedAt: nowIso() },
  });
}

/** Prepare a failed run for retry: completed steps are kept; failed/skipped ones go back to pending. */
export async function resetUnfinishedSteps(processingId: string): Promise<void> {
  await prisma.stepRun.updateMany({
    where: { processingId, status: { in: ["failed", "skipped", "running", "pending"] } },
    data: {
      status: "pending",
      rawResponse: null,
      output: null,
      errorCode: null,
      errorMessage: null,
      errorDetails: null,
      startedAt: null,
      completedAt: null,
      updatedAt: nowIso(),
    },
  });
}

/** Add rows for steps registered after this run was created (so old runs can be continued). */
export async function ensureStepRows(processingId: string, steps: { id: string; order: number }[]): Promise<void> {
  if (!steps.length) return;
  const now = nowIso();
  await prisma.stepRun.createMany({
    data: steps.map((step) => ({ id: randomUUID(), processingId, stepId: step.id, stepOrder: step.order, status: "pending", createdAt: now, updatedAt: now })),
    skipDuplicates: true,
  });
}

/** Runs left "running" by a crash or restart are marked failed so they can be inspected and retried. */
export async function recoverStaleRuns(): Promise<void> {
  const staleBefore = new Date(Date.now() - STALE_AFTER_MS).toISOString();
  const now = nowIso();
  const stale = await prisma.processingRun.findMany({
    where: { status: { in: ["pending", "running"] }, updatedAt: { lte: staleBefore } },
    select: { id: true },
  });
  if (!stale.length) return;
  const ids = stale.map((s) => s.id);
  await prisma.$transaction([
    prisma.stepRun.updateMany({
      where: { processingId: { in: ids }, status: "running" },
      data: {
        status: "failed",
        errorCode: "INTERRUPTED",
        errorMessage: "Processing was interrupted (for example by a server restart).",
        completedAt: now,
        updatedAt: now,
      },
    }),
    prisma.stepRun.updateMany({ where: { processingId: { in: ids }, status: "pending" }, data: { status: "skipped", updatedAt: now } }),
    prisma.processingRun.updateMany({
      where: { id: { in: ids } },
      data: {
        status: "failed",
        errorCode: "INTERRUPTED",
        errorMessage: "Processing was interrupted. Retry to continue from the failed step.",
        updatedAt: now,
      },
    }),
  ]);
}
