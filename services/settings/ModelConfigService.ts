import "server-only";
import { nowIso, prisma } from "@/lib/database/prisma";
import { AppError } from "@/lib/errors";
import { listSteps } from "@/services/processing/registry";

/**
 * Per-step LLM model configuration. Each processing step has its own model,
 * chosen by admins in Settings and stored in `step_model_configs`. Models are
 * read fresh from here on every run (no env var, no restart needed). The set of
 * steps comes from the processing registry, so step ids are never hardcoded.
 */

export interface StepModel {
  stepId: string;
  stepName: string;
  order: number;
  model: string;
}

const MAX_MODEL_CHARS = 100;
// Model identifiers across providers use letters, digits and . _ - : /
// e.g. "gpt-4.1-mini", "o4-mini", "ft:gpt-4.1-mini:org::abc123".
const MODEL_RE = /^[a-zA-Z0-9._:/-]+$/;

/** The configured model for a step, read at execution time. Throws if unset. */
export async function getStepModel(stepId: string): Promise<string> {
  const row = await prisma.stepModelConfig.findUnique({ where: { stepId }, select: { model: true } });
  const model = row?.model.trim();
  if (!model) {
    const name = listSteps().find((s) => s.id === stepId)?.name ?? stepId;
    throw new AppError("MODEL_NOT_CONFIGURED", `No model is configured for “${name}”. Set it in Settings.`, 422);
  }
  return model;
}

/** Every processing step with its currently configured model (blank if unset), for the admin UI. */
export async function listStepModels(): Promise<StepModel[]> {
  const rows = await prisma.stepModelConfig.findMany({ select: { stepId: true, model: true } });
  const byId = new Map(rows.map((r) => [r.stepId, r.model]));
  return listSteps().map((step) => ({
    stepId: step.id,
    stepName: step.name,
    order: step.order,
    model: byId.get(step.id)?.trim() ?? "",
  }));
}

/** Steps missing a model, as human-readable problems (used in processing preconditions). */
export async function modelConfigProblems(): Promise<string[]> {
  const models = await listStepModels();
  return models
    .filter((s) => !s.model)
    .map((s) => `No model is configured for “${s.stepName}”. Set it in Settings.`);
}

/** Admin save: validate and upsert the model for every registered step. */
export async function updateStepModels(raw: unknown): Promise<StepModel[]> {
  const input = ((raw as { models?: unknown } | null)?.models ?? {}) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  const validated: { stepId: string; model: string }[] = [];

  for (const step of listSteps()) {
    const value = input[step.id];
    const model = typeof value === "string" ? value.trim() : "";
    if (!model) fields[step.id] = "Enter a model.";
    else if (model.length > MAX_MODEL_CHARS) fields[step.id] = `Too long (max ${MAX_MODEL_CHARS}).`;
    else if (!MODEL_RE.test(model)) fields[step.id] = "Use letters, numbers and . _ - : / only.";
    else validated.push({ stepId: step.id, model });
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError("VALIDATION_ERROR", "Fix the highlighted model names.", 400, fields);
  }

  const now = nowIso();
  await prisma.$transaction(
    validated.map((v) =>
      prisma.stepModelConfig.upsert({
        where: { stepId: v.stepId },
        create: { stepId: v.stepId, model: v.model, createdAt: now, updatedAt: now },
        update: { model: v.model, updatedAt: now },
      }),
    ),
  );
  return listStepModels();
}
