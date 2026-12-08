import "server-only";
import { prisma, TX_OPTIONS } from "@/lib/database/prisma";
import { parseJson } from "@/lib/jsonValue";
import { getAIProvider } from "@/services/ai/AIService";
import { getProfileInfoJson } from "@/services/profiles/ProfileService";
import { describeStepFailure } from "./errors";
import * as repo from "./ProcessingRepository";
import { listSteps } from "./registry";
import { StepExecutionError } from "./types";

/** Ids of runs currently executing in this process (guards against double execution). */
const globalRunning = globalThis as typeof globalThis & { __runningPipelines?: Set<string> };
const running = (globalRunning.__runningPipelines ??= new Set<string>());

export function isPipelineRunning(processingId: string): boolean {
  return running.has(processingId);
}

/**
 * Execute a run's steps sequentially in registry order. Steps already
 * completed (e.g. on retry) are skipped and their outputs passed forward.
 * The first failure stops the pipeline; earlier results are preserved and
 * later steps are marked skipped. Never throws.
 */
export async function runPipeline(processingId: string, signedInProfileId: string): Promise<void> {
  if (running.has(processingId)) return;
  running.add(processingId);
  try {
    await execute(processingId, signedInProfileId);
  } catch (error) {
    // Persistence failed outside a step (e.g. the database became unavailable).
    console.error(`[processing] run=${processingId} pipeline_error:`, error instanceof Error ? error.message : error);
    try {
      await repo.markRunFailed(processingId, "DB_ERROR", "Processing results could not be saved.");
    } catch {
      // nothing more we can do; recoverStaleRuns() will mark it later
    }
  } finally {
    running.delete(processingId);
  }
}

async function execute(processingId: string, signedInProfileId: string) {
  const run = await repo.getRun(processingId);
  const ai = getAIProvider();
  // Always the profile JSON of the user who started (or retried) this run,
  // resolved once per run; profile edits apply on the next run/retry. Steps 3
  // and 4 validate it and take the candidate's identity from it.
  const profileInfo = parseJson(await getProfileInfoJson(signedInProfileId));
  const previousOutputs: Record<string, unknown> = {};

  for (const step of listSteps()) {
    const record = run.steps.find((s) => s.stepId === step.id);
    if (record?.status === "completed") {
      previousOutputs[step.id] = record.output;
      continue;
    }

    await repo.markRunRunning(processingId, step.id);
    await repo.markStepRunning(processingId, step.id);
    const startedAt = Date.now();

    try {
      const result = await step.execute({
        processingId,
        jobTitle: run.jobTitle,
        jobDescription: run.jobDescription,
        jobUrl: run.jobUrl,
        profileInfo,
        previousOutputs: { ...previousOutputs },
        ai,
      });
      // Mark completed and save the step's job records atomically: a failure
      // here leaves no partial results and the step is reported as failed.
      await prisma.$transaction(async (tx) => {
        await repo.markStepCompleted(tx, processingId, step.id, result);
        await step.persist?.(tx, processingId, result.output);
      }, TX_OPTIONS);
      previousOutputs[step.id] = result.output;
      console.info(`[processing] run=${processingId} step=${step.id} completed in ${Date.now() - startedAt}ms`);
    } catch (error) {
      const failure = describeStepFailure(error, step.id);
      const partial = error instanceof StepExecutionError ? error.partial : {};
      await repo.markStepFailed(processingId, step.id, { ...failure, ...partial });
      await repo.markPendingStepsSkipped(processingId);
      await repo.markRunFailed(processingId, failure.code, `${step.name} failed: ${failure.message}`);
      return;
    }
  }

  await repo.markRunCompleted(processingId);
}
