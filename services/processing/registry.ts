import "server-only";
import { z } from "zod";
import type { StepInfo } from "@/types/processing";
import { StackClassificationStep } from "./steps/StackClassificationStep";
import { TailoredCoverLetterStep } from "./steps/TailoredCoverLetterStep";
import { TailoredResumeStep } from "./steps/TailoredResumeStep";
import { ToolsExtractionStep } from "./steps/ToolsExtractionStep";
import type { StepDefinition } from "./types";

/**
 * Registered processing steps, executed in `order`. To add a step: create it in
 * ./steps implementing StepDefinition and add it here. The pipeline, UI, and
 * Prompt Management pick it up automatically.
 */
const STEPS: StepDefinition[] = [
  ToolsExtractionStep,
  StackClassificationStep,
  TailoredResumeStep,
  TailoredCoverLetterStep,
].sort((a, b) => a.order - b.order);

// Fail fast on registry mistakes (duplicate ids, dependencies out of order).
(() => {
  const seen = new Set<string>();
  for (const step of STEPS) {
    if (seen.has(step.id)) throw new Error(`Duplicate processing step id: ${step.id}`);
    for (const dep of step.dependsOn) {
      if (!seen.has(dep)) throw new Error(`Step ${step.id} depends on ${dep}, which must come earlier.`);
    }
    seen.add(step.id);
  }
})();

export function listSteps(): StepDefinition[] {
  return STEPS;
}

export function getStep(id: string): StepDefinition | undefined {
  return STEPS.find((s) => s.id === id);
}

function toInfo(step: StepDefinition): StepInfo {
  return {
    id: step.id,
    name: step.name,
    order: step.order,
    description: step.description,
    variables: step.variables,
    outputContract: step.contract
      ? (z.toJSONSchema(step.contract, { io: "input", unrepresentable: "any" }) as Record<string, unknown>)
      : null,
  };
}

export function listStepInfo(): StepInfo[] {
  return STEPS.map(toInfo);
}

export function getStepInfo(id: string): StepInfo | undefined {
  const step = getStep(id);
  return step ? toInfo(step) : undefined;
}
