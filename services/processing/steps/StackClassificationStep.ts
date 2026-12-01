import "server-only";
import { listResumes } from "@/services/resumes/ResumeService";
import { StackClassificationContract } from "../contracts";
import { saveStackClassification } from "../JobResultsRepository";
import { runPromptStep } from "../promptStep";
import type { StepDefinition } from "../types";
import { TOOLS_EXTRACTION_STEP_ID } from "./ToolsExtractionStep";

export const STACK_CLASSIFICATION_STEP_ID = "stack_classification";

/**
 * Step 2: classify the job into the best-matching stack / resume profile.
 * Receives the job description, Step 1's validated output, and the active
 * base resumes (id, name, stack) so the prompt can choose among real profiles.
 * No stacks or rules are hardcoded; they come from the prompt and the data.
 */
export const StackClassificationStep: StepDefinition = {
  id: STACK_CLASSIFICATION_STEP_ID,
  name: "Resume / Stack Classification",
  order: 2,
  description: "Classifies the job into the most suitable technical stack or resume profile.",
  dependsOn: [TOOLS_EXTRACTION_STEP_ID],
  requiresPrompt: true,
  variables: [
    { name: "JOB_TITLE", description: "The job title entered for this run." },
    { name: "JOB_DESCRIPTION", description: "The job description entered for this run." },
    {
      name: "TOOLS_EXTRACTION",
      description: "Validated JSON output of Step 1 (Tools and Frameworks Extraction), exactly as returned.",
      sourceStepId: TOOLS_EXTRACTION_STEP_ID,
    },
    {
      name: "AVAILABLE_RESUMES",
      description: "JSON list of active base resumes: id, name, and stack label for each.",
    },
  ],

  contract: StackClassificationContract,

  async execute(ctx) {
    const availableResumes = (await listResumes({ activeOnly: true })).map((r) => ({
      id: r.id,
      name: r.name,
      stack: r.stack,
    }));
    return runPromptStep(
      STACK_CLASSIFICATION_STEP_ID,
      {
        JOB_TITLE: ctx.jobTitle,
        JOB_DESCRIPTION: ctx.jobDescription,
        TOOLS_EXTRACTION: ctx.previousOutputs[TOOLS_EXTRACTION_STEP_ID],
        AVAILABLE_RESUMES: availableResumes,
      },
      ctx,
      StackClassificationContract,
    );
  },

  async persist(db, processingId, output) {
    await saveStackClassification(db, processingId, output);
  },
};
