import "server-only";
import { createHash } from "node:crypto";
import { ConfigError, getProviderConfig } from "@/lib/env";
import { AppError, notFound } from "@/lib/errors";
import { MAX_JD_CHARS, MIN_JD_CHARS, normalizeText } from "@/lib/validation";
import { getStepReadiness } from "@/services/prompts/PromptService";
import { modelConfigProblems } from "@/services/settings/ModelConfigService";
import type { ProcessingRun, ProcessingRunSummary, RunViewer } from "@/types/processing";
import { isPipelineRunning } from "./ProcessingPipeline";
import * as repo from "./ProcessingRepository";
import { assertProfileIdentity } from "./profileIdentity";
import { listSteps } from "./registry";

/**
 * Orchestration entry points used by the API. Execution itself happens in
 * ProcessingPipeline; callers schedule it after responding (see the routes).
 */

/** Everything that must be in place before processing can start. */
export async function checkPreconditions(): Promise<string[]> {
  const problems: string[] = [];
  for (const step of await getStepReadiness()) {
    const definition = listSteps().find((s) => s.id === step.id);
    if (definition?.requiresPrompt && !step.ready && step.problem) problems.push(step.problem);
  }
  try {
    getProviderConfig();
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    problems.push(`AI provider is not configured: ${error.message}`);
  }
  // Each step needs a model configured in Settings (replaces the old env model).
  problems.push(...(await modelConfigProblems()));
  return problems;
}

async function assertReady() {
  const problems = await checkPreconditions();
  if (problems.length) {
    throw new AppError("PRECONDITION_FAILED", problems.join(" "), 422, { preconditions: problems.join("\n") });
  }
}

function validateJobDescription(raw: unknown): string {
  const text = typeof raw === "string" ? normalizeText(raw) : "";
  if (!text) throw new AppError("VALIDATION_ERROR", "Paste the job description to process.", 400);
  if (text.length < MIN_JD_CHARS) {
    throw new AppError(
      "VALIDATION_ERROR",
      `The job description looks incomplete (minimum ${MIN_JD_CHARS} characters). Paste the full posting.`,
      400,
    );
  }
  if (text.length > MAX_JD_CHARS) {
    throw new AppError(
      "VALIDATION_ERROR",
      `The job description is too long (maximum ${MAX_JD_CHARS.toLocaleString("en-US")} characters).`,
      400,
    );
  }
  return text;
}

const MAX_JOB_TITLE_CHARS = 200;
const MAX_JOB_URL_CHARS = 2000;

function validateJobTitle(raw: unknown): string {
  const title = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!title) throw new AppError("VALIDATION_ERROR", "Enter the job title.", 400, { jobTitle: "Enter the job title." });
  if (title.length > MAX_JOB_TITLE_CHARS) {
    const message = `The job title is too long (maximum ${MAX_JOB_TITLE_CHARS} characters).`;
    throw new AppError("VALIDATION_ERROR", message, 400, { jobTitle: message });
  }
  return title;
}

function validateJobUrl(raw: unknown): string {
  const url = typeof raw === "string" ? raw.trim() : "";
  if (!url) return "";
  if (url.length > MAX_JOB_URL_CHARS) {
    throw new AppError("VALIDATION_ERROR", "The job URL is too long.", 400, { jobUrl: "The job URL is too long." });
  }
  return url;
}

/** Create a processing run. The caller schedules runPipeline(id, signedInProfileId). */
export async function startProcessing(input: {
  jobTitle?: unknown;
  jobDescription?: unknown;
  jobUrl?: unknown;
  profileId?: string | null;
}): Promise<ProcessingRun> {
  const jobTitle = validateJobTitle(input.jobTitle);
  const jobDescription = validateJobDescription(input.jobDescription);
  const jobUrl = validateJobUrl(input.jobUrl);
  const profileId = input.profileId ?? null;
  await assertProfileIdentity(profileId);
  await assertReady();
  await repo.recoverStaleRuns();

  // Same profile + title + description already processing => duplicate request.
  const hash = createHash("sha256").update(`${profileId ?? ""}\n${jobTitle}\n${jobDescription}`).digest("hex");
  const created = await repo.createRun(
    jobTitle,
    jobDescription,
    jobUrl,
    profileId,
    hash,
    listSteps().map((s) => ({ id: s.id, order: s.order })),
  );
  if (created.duplicateOf) {
    throw new AppError(
      "DUPLICATE_PROCESSING",
      "This job is already being processed. Its progress is shown below.",
      409,
      { processingId: created.duplicateOf },
    );
  }
  return repo.getRun(created.id as string);
}

/**
 * Enforce per-user access to a run. Admins may access any run; business
 * developers only runs they created. A run owned by someone else is reported as
 * "not found" so its existence is not revealed. The viewer identity comes from
 * the authenticated session — never from client-supplied ids.
 */
export async function assertRunAccess(viewer: RunViewer, id: string): Promise<void> {
  const owner = await repo.findRunOwner(id);
  if (!owner) throw notFound("Processing run");
  if (viewer.role !== "admin" && owner.profileId !== viewer.id) throw notFound("Processing run");
}

/** Re-run a failed run from its first unfinished step, keeping completed results. */
export async function retryProcessing(viewer: RunViewer, id: string): Promise<ProcessingRun> {
  await assertRunAccess(viewer, id);
  const run = await repo.getRun(id);
  if (run.status === "completed") {
    throw new AppError("INVALID_STATE", "This run already completed successfully.", 409);
  }
  if (run.status === "running" || isPipelineRunning(id)) {
    throw new AppError("DUPLICATE_PROCESSING", "This run is already processing.", 409, { processingId: id });
  }
  await assertProfileIdentity(viewer.id);
  await assertReady();
  await repo.ensureStepRows(id, listSteps().map((s) => ({ id: s.id, order: s.order })));
  await repo.resetUnfinishedSteps(id);
  await repo.markRunRunning(id, null);
  return repo.getRun(id);
}

export async function getProcessing(viewer: RunViewer, id: string): Promise<ProcessingRun> {
  await repo.recoverStaleRuns();
  await assertRunAccess(viewer, id);
  return repo.getRun(id);
}

export async function listProcessing(
  viewer: RunViewer,
  limit?: number,
): Promise<{ runs: ProcessingRunSummary[]; hasMore: boolean }> {
  await repo.recoverStaleRuns();
  return repo.listRuns(viewer, limit);
}

export async function deleteProcessing(viewer: RunViewer, id: string): Promise<void> {
  await assertRunAccess(viewer, id);
  if (isPipelineRunning(id)) {
    throw new AppError("INVALID_STATE", "A run cannot be deleted while it is processing.", 409);
  }
  await repo.deleteRun(id);
}
