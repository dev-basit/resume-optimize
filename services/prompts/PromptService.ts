import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isUniqueViolation, nowIso, prisma } from "@/lib/database/prisma";
import { AppError, notFound } from "@/lib/errors";
import { OutputSchemaError, compileOutputSchema } from "@/lib/outputSchema";
import { unknownVariables } from "@/lib/promptTemplate";
import { getStepInfo, listStepInfo } from "@/services/processing/registry";
import type { StepReadiness } from "@/types/processing";
import type { Prompt, PromptInput, PromptSnapshot } from "@/types/prompt";

/**
 * Prompt management: the single source of truth for AI instructions used by
 * processing steps. Each step uses the one enabled prompt assigned to it.
 */

interface PromptRow {
  id: string;
  name: string;
  description: string;
  stepId: string;
  content: string;
  outputSchema: string;
  schemaFormat: string;
  enabled: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

function toPrompt(row: PromptRow): Prompt {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    stepId: row.stepId,
    content: row.content,
    outputSchema: row.outputSchema,
    schemaFormat: row.schemaFormat as Prompt["schemaFormat"],
    enabled: row.enabled === 1,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const PromptInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120, "Name is too long (max 120 characters)."),
  description: z.string().trim().max(1000, "Description is too long (max 1000 characters).").default(""),
  stepId: z.string().trim().min(1, "Choose the processing step this prompt is for."),
  content: z
    .string()
    .trim()
    .min(1, "Prompt instructions are required.")
    .max(50_000, "Prompt instructions are too long (max 50,000 characters)."),
  outputSchema: z.string().max(50_000, "Expected output is too long (max 50,000 characters).").default(""),
  schemaFormat: z.enum(["json_schema", "example", "none"]).default("none"),
  enabled: z.boolean().default(true),
});

function validateInput(raw: unknown): PromptInput {
  const parsed = PromptInputSchema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
    throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid prompt.", 400, fields);
  }
  const input = parsed.data;

  const step = getStepInfo(input.stepId);
  if (!step) {
    throw new AppError("VALIDATION_ERROR", "Unknown processing step.", 400, { stepId: "Unknown processing step." });
  }
  const unknown = unknownVariables(input.content, step.variables);
  if (unknown.length) {
    const message = `Unknown variable${unknown.length > 1 ? "s" : ""} ${unknown.map((v) => `{{${v}}}`).join(", ")}. Available for this step: ${step.variables.map((v) => `{{${v.name}}}`).join(", ")}.`;
    throw new AppError("VALIDATION_ERROR", message, 400, { content: message });
  }
  if (input.schemaFormat !== "none" && !input.outputSchema.trim()) {
    throw new AppError("VALIDATION_ERROR", "Provide the expected output, or choose “No schema”.", 400, {
      outputSchema: "Provide the expected output, or choose “No schema”.",
    });
  }
  try {
    compileOutputSchema(input.outputSchema, input.schemaFormat);
  } catch (error) {
    if (error instanceof OutputSchemaError) {
      throw new AppError("VALIDATION_ERROR", error.message, 400, { outputSchema: error.message });
    }
    throw error;
  }
  if (input.schemaFormat === "none") input.outputSchema = "";
  return input;
}

function conflictIfDuplicateEnabled(error: unknown, stepId: string): never {
  if (isUniqueViolation(error)) {
    const step = getStepInfo(stepId);
    throw new AppError(
      "PROMPT_CONFLICT",
      `Another enabled prompt is already assigned to “${step?.name ?? stepId}”. Disable it first, or save this prompt as disabled.`,
      409,
      { enabled: "Another enabled prompt already uses this step." },
    );
  }
  throw error;
}

export async function listPrompts(): Promise<Prompt[]> {
  const rows = await prisma.prompt.findMany({
    orderBy: [{ stepId: "asc" }, { enabled: "desc" }, { updatedAt: "desc" }],
  });
  return rows.map(toPrompt);
}

export async function getPrompt(id: string): Promise<Prompt> {
  const row = await prisma.prompt.findUnique({ where: { id } });
  if (!row) throw notFound("Prompt");
  return toPrompt(row);
}

export async function createPrompt(raw: unknown): Promise<Prompt> {
  const input = validateInput(raw);
  const now = nowIso();
  try {
    const created = await prisma.prompt.create({
      data: {
        id: randomUUID(),
        name: input.name,
        description: input.description,
        stepId: input.stepId,
        content: input.content,
        outputSchema: input.outputSchema,
        schemaFormat: input.schemaFormat,
        enabled: input.enabled ? 1 : 0,
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
    });
    return toPrompt(created);
  } catch (error) {
    conflictIfDuplicateEnabled(error, input.stepId);
  }
}

export async function updatePrompt(id: string, raw: unknown): Promise<Prompt> {
  const current = await getPrompt(id);
  const input = validateInput(raw);
  // The version tracks changes that affect AI behavior (instructions, schema, step).
  const behaviorChanged =
    current.content !== input.content ||
    current.outputSchema !== input.outputSchema ||
    current.schemaFormat !== input.schemaFormat ||
    current.stepId !== input.stepId;
  try {
    const updated = await prisma.prompt.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        stepId: input.stepId,
        content: input.content,
        outputSchema: input.outputSchema,
        schemaFormat: input.schemaFormat,
        enabled: input.enabled ? 1 : 0,
        version: { increment: behaviorChanged ? 1 : 0 },
        updatedAt: nowIso(),
      },
    });
    return toPrompt(updated);
  } catch (error) {
    conflictIfDuplicateEnabled(error, input.stepId);
  }
}

export async function setPromptEnabled(id: string, enabled: boolean): Promise<Prompt> {
  const current = await getPrompt(id);
  try {
    const updated = await prisma.prompt.update({ where: { id }, data: { enabled: enabled ? 1 : 0, updatedAt: nowIso() } });
    return toPrompt(updated);
  } catch (error) {
    conflictIfDuplicateEnabled(error, current.stepId);
  }
}

export async function deletePrompt(id: string): Promise<void> {
  const result = await prisma.prompt.deleteMany({ where: { id } });
  if (result.count === 0) throw notFound("Prompt");
}

/**
 * The enabled prompt for a step, or a clear error explaining what is missing.
 * Used both for the pre-processing check and when a step executes.
 */
export async function getActivePromptForStep(stepId: string): Promise<Prompt> {
  const step = getStepInfo(stepId);
  const name = step?.name ?? stepId;
  const rows = await prisma.prompt.findMany({ where: { stepId }, orderBy: [{ enabled: "desc" }, { updatedAt: "desc" }] });
  if (rows.length === 0) {
    throw new AppError("PROMPT_MISSING", `No prompt is configured for “${name}”. Add one in Prompts.`, 422);
  }
  const enabled = rows.find((r) => r.enabled === 1);
  if (!enabled) {
    throw new AppError("PROMPT_DISABLED", `The prompt for “${name}” is disabled. Enable it in Prompts.`, 422);
  }
  return toPrompt(enabled);
}

export function snapshotPrompt(prompt: Prompt): PromptSnapshot {
  return {
    id: prompt.id,
    name: prompt.name,
    version: prompt.version,
    content: prompt.content,
    outputSchema: prompt.outputSchema,
    schemaFormat: prompt.schemaFormat,
  };
}

/** Readiness of every registered step (used by the Resumes and Prompts screens). */
export async function getStepReadiness(): Promise<StepReadiness[]> {
  return Promise.all(
    listStepInfo().map(async (step) => {
      try {
        const prompt = await getActivePromptForStep(step.id);
        try {
          compileOutputSchema(prompt.outputSchema, prompt.schemaFormat);
        } catch (error) {
          return {
            ...step,
            prompt: { id: prompt.id, name: prompt.name, enabled: true },
            ready: false,
            problem: error instanceof Error ? `Invalid expected output: ${error.message}` : "Invalid expected output.",
          };
        }
        return { ...step, prompt: { id: prompt.id, name: prompt.name, enabled: true }, ready: true, problem: null };
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        const disabled =
          error.code === "PROMPT_DISABLED"
            ? await prisma.prompt.findFirst({ where: { stepId: step.id }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true } })
            : null;
        return {
          ...step,
          prompt: disabled ? { id: disabled.id, name: disabled.name, enabled: false } : null,
          ready: false,
          problem: error.message,
        };
      }
    }),
  );
}
