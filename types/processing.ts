import type { Role } from "./profile";
import type { PromptSnapshot } from "./prompt";

export type ProcessingStatus = "pending" | "running" | "completed" | "failed";
export type StepStatus = "pending" | "running" | "completed" | "failed" | "skipped";

/**
 * Who is requesting run data. Used to scope queries to the owner: business
 * developers see only runs they created; admins see everyone's. The identity is
 * always derived from the authenticated session, never from client input.
 */
export interface RunViewer {
  id: string;
  role: Role;
}

/** A variable a step makes available to its prompt as {{name}}. */
export interface StepVariable {
  name: string;
  description: string;
  /** Set when the variable is the validated output of an earlier step. */
  sourceStepId?: string;
}

/** Public description of a registered processing step. */
export interface StepInfo {
  id: string;
  name: string;
  order: number;
  description: string;
  variables: StepVariable[];
  /** JSON Schema of the output fields the application requires (if any). */
  outputContract: Record<string, unknown> | null;
}

/** Structured results saved against a job (processing run). */
export interface JobResults {
  tools: { name: string; score: number }[];
  resumeStacks: { name: string; score: number; resumeId: string | null; resumeName: string | null }[];
  /** Integer years from the classification step (0 when missing). */
  experienceYears: number;
}

export interface StepReadiness extends StepInfo {
  prompt: { id: string; name: string; enabled: boolean } | null;
  ready: boolean;
  problem: string | null;
}

export interface StepRun {
  id: string;
  processingId: string;
  stepId: string;
  stepName: string;
  order: number;
  status: StepStatus;
  input: unknown;
  prompt: PromptSnapshot | null;
  rawResponse: string | null;
  output: unknown;
  /** `details` holds author-facing specifics, e.g. which schema fields failed validation. */
  error: { code: string; message: string; details: string | null } | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ProcessingRun {
  id: string;
  jobTitle: string;
  jobDescription: string;
  /** Optional link to the job posting, saved with the run. */
  jobUrl: string;
  /** The profile whose centralized JSON is used for tailored generation. */
  profileId: string | null;
  status: ProcessingStatus;
  currentStep: string | null;
  selectedResumeId: string | null;
  error: { code: string; message: string } | null;
  createdAt: string;
  updatedAt: string;
  steps: StepRun[];
  results: JobResults;
}

export interface ProcessingRunSummary {
  id: string;
  status: ProcessingStatus;
  currentStep: string | null;
  jobTitleHint: string;
  createdAt: string;
  updatedAt: string;
}
