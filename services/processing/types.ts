import type { z } from "zod";
import type { Db } from "@/lib/database/prisma";
import type { AIProvider } from "@/types/ai";
import type { StepInfo } from "@/types/processing";
import type { PromptSnapshot } from "@/types/prompt";

/** Everything a step may read while executing. */
export interface StepContext {
  processingId: string;
  jobTitle: string;
  jobDescription: string;
  /** Optional job posting URL saved with the run. */
  jobUrl: string;
  /** The signed-in profile's parsed centralized profile JSON (or {}). */
  profileInfo: unknown;
  /** Validated outputs of earlier completed steps, keyed by step id. */
  previousOutputs: Readonly<Record<string, unknown>>;
  ai: AIProvider;
  signal?: AbortSignal;
}

export interface StepExecutionResult {
  /** Validated structured output (made available to later steps). */
  output: unknown;
  /** Data the step actually used (stored as the input snapshot). */
  input: unknown;
  rawResponse?: string;
  prompt?: PromptSnapshot;
}

/**
 * A processing step. Register new steps in registry.ts; the pipeline runs them
 * in `order`, passing earlier outputs forward. Each step lives in its own file.
 */
export interface StepDefinition extends Omit<StepInfo, "outputContract"> {
  /** Steps whose outputs this step needs (must come earlier in the order). */
  dependsOn: string[];
  /** Whether the step needs an enabled prompt (checked before processing starts). */
  requiresPrompt: boolean;
  /**
   * Output contract enforced in addition to the prompt's expected output, for
   * steps whose fields the application reads. Shown in the prompt editor.
   */
  contract?: z.ZodType;
  execute(ctx: StepContext): Promise<StepExecutionResult>;
  /**
   * Save derived records for the job. Runs in the same transaction that marks
   * the step completed, so results are never half-saved. Must be idempotent
   * (re-running the step replaces its previous records).
   */
  persist?(db: Db, processingId: string, output: unknown): void | Promise<void>;
}

/**
 * Wraps a step failure with whatever the step had resolved before failing
 * (input, prompt snapshot), so failed runs can still be inspected.
 */
export class StepExecutionError extends Error {
  constructor(
    readonly original: unknown,
    readonly partial: { input?: unknown; prompt?: PromptSnapshot },
  ) {
    super(original instanceof Error ? original.message : "Step failed");
    this.name = "StepExecutionError";
  }
}
