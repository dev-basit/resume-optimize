import "server-only";
import { AppError } from "@/lib/errors";
import { OutputSchemaError, compileOutputSchema } from "@/lib/outputSchema";
import { getActivePromptForStep, snapshotPrompt } from "@/services/prompts/PromptService";
import { getStepModel } from "@/services/settings/ModelConfigService";
import { z } from "zod";
import { renderPrompt } from "@/lib/promptTemplate";
import { extractJSON } from "@/services/ai/json";
import { StepExecutionError, type StepContext, type StepExecutionResult } from "./types";

/**
 * Shared execution for steps driven by a managed prompt: load the step's
 * enabled prompt, render it with the step's variables, call the configured AI
 * provider, and validate the response against the prompt's expected output.
 */
export async function runPromptStep(
  stepId: string,
  variables: Record<string, unknown>,
  ctx: StepContext,
  contract?: z.ZodType,
): Promise<StepExecutionResult> {
  const prompt = await getActivePromptForStep(stepId);
  // Resolved fresh on every run so admin changes take effect immediately.
  const model = await getStepModel(stepId);
  const snapshot = snapshotPrompt(prompt);

  let compiled;
  try {
    compiled = compileOutputSchema(prompt.outputSchema, prompt.schemaFormat);
  } catch (error) {
    if (error instanceof OutputSchemaError) {
      throw new AppError("PROMPT_INVALID", `The expected output for prompt “${prompt.name}” is invalid: ${error.message}`, 422);
    }
    throw error;
  }

  // The response must satisfy both the prompt's expected output and the step's
  // contract; validation issues from either feed the model's correction attempt.
  const validator = contract ? z.intersection(compiled.validator, contract) : compiled.validator;
  const jsonSchema =
    contract && prompt.schemaFormat === "none"
      ? (z.toJSONSchema(contract, { unrepresentable: "any" }) as Record<string, unknown>)
      : compiled.jsonSchema;

  const { system, user } = renderPrompt(prompt.content, variables);
  try {
    const result = await ctx.ai.generateStructured({
      name: stepId,
      model,
      system,
      user,
      schema: validator,
      jsonSchema,
      // Rank 3: group this step's calls into one prompt-cache bucket.
      cacheKey: stepId,
      signal: ctx.signal,
    });
    // Store the complete JSON exactly as returned (validation never strips fields).
    let output: unknown = result.data;
    try {
      output = extractJSON(result.raw);
    } catch {
      // keep the validated data
    }
    return { output, rawResponse: result.raw, prompt: snapshot, input: variables };
  } catch (error) {
    throw new StepExecutionError(error, { input: variables, prompt: snapshot });
  }
}
