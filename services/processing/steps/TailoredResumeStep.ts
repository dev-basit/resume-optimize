import "server-only";
import { AppError } from "@/lib/errors";
import { parseJson } from "@/lib/jsonValue";
import { resolveTemplateJson } from "@/services/domains/EngineeringDomainService";
import { upsertTailoredJson } from "../GeneratedDocumentRepository";
import { applyIdentityToResume, requireProfileIdentity } from "../profileIdentity";
import { runPromptStep } from "../promptStep";
import type { StepDefinition } from "../types";
import { STACK_CLASSIFICATION_STEP_ID } from "./StackClassificationStep";
import { TOOLS_EXTRACTION_STEP_ID } from "./ToolsExtractionStep";

export const TAILORED_RESUME_STEP_ID = "tailored_resume";

/** Read the engineering_domain string from Step 2's output. */
export function engineeringDomainOf(step2Output: unknown): string {
  if (step2Output && typeof step2Output === "object" && "engineering_domain" in step2Output) {
    const value = (step2Output as Record<string, unknown>).engineering_domain;
    if (typeof value === "string") return value;
  }
  return "";
}

/**
 * Step 3 (Part A): tailor the engineering domain's base resume JSON to the job.
 * The base template is selected automatically from Step 2's engineering_domain,
 * combined with the signed-in profile's centralized JSON and Step 2's output.
 * The schema and keys are preserved by the prompt; only the content changes.
 * The PDF (Part B) is rendered on demand from the stored JSON — never here.
 */
export const TailoredResumeStep: StepDefinition = {
  id: TAILORED_RESUME_STEP_ID,
  name: "Tailored Resume",
  order: 3,
  description: "Tailors the engineering domain's base resume JSON to the job, preserving its schema and keys.",
  dependsOn: [STACK_CLASSIFICATION_STEP_ID],
  requiresPrompt: true,
  variables: [
    { name: "JOB_TITLE", description: "The job title entered for this run." },
    { name: "PROFILE_INFO_JSON", description: "The signed-in profile's centralized profile JSON." },
    {
      name: "JOB_INFO_JSON",
      description: "Step 2 (Resume / Stack Classification) output JSON.",
      sourceStepId: STACK_CLASSIFICATION_STEP_ID,
    },
    {
      name: "TOOLS_EXTRACTION",
      description: "Validated JSON output of Step 1 (Tools and Frameworks Extraction), exactly as returned.",
      sourceStepId: TOOLS_EXTRACTION_STEP_ID,
    },
    { name: "BASE_RESUME_JSON", description: "The base resume JSON for the engineering domain from Step 2 (selected automatically)." },
  ],

  async execute(ctx) {
    // Validate the signed-in profile before spending an AI call on it.
    const identity = requireProfileIdentity(ctx.profileInfo);
    const step2 = ctx.previousOutputs[STACK_CLASSIFICATION_STEP_ID];
    const domain = engineeringDomainOf(step2);
    if (!domain) {
      throw new AppError("MISSING_DOMAIN", "Step 2 did not provide an engineering_domain to select a base resume.", 422);
    }
    const base = await resolveTemplateJson(domain, "resume");
    if (!base) {
      throw new AppError(
        "MISSING_BASE_TEMPLATE",
        `No base resume JSON is configured for engineering domain “${domain}”. Add it in Engineering Domains.`,
        422,
      );
    }
    const result = await runPromptStep(
      TAILORED_RESUME_STEP_ID,
      {
        JOB_TITLE: ctx.jobTitle,
        PROFILE_INFO_JSON: ctx.profileInfo,
        JOB_INFO_JSON: step2,
        TOOLS_EXTRACTION: ctx.previousOutputs[TOOLS_EXTRACTION_STEP_ID],
        BASE_RESUME_JSON: parseJson(base.json),
      },
      ctx,
    );
    // The candidate's name and contact details always come from the profile,
    // never from the base template the model was given.
    return { ...result, output: applyIdentityToResume(result.output, identity) };
  },

  // Store the tailored JSON verbatim for retrieval, regeneration and PDF rendering.
  async persist(db, processingId, output) {
    await upsertTailoredJson(db, processingId, "resume", JSON.stringify(output ?? {}));
  },
};
