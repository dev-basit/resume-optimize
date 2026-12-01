import "server-only";
import { ToolsExtractionContract } from "../contracts";
import { saveExtractedTools } from "../JobResultsRepository";
import { runPromptStep } from "../promptStep";
import type { StepDefinition } from "../types";

export const TOOLS_EXTRACTION_STEP_ID = "tools_extraction";

/**
 * Step 1: extract tools, frameworks, and technical requirements from the job
 * description. Instructions and output structure come entirely from the
 * prompt assigned to this step in Prompt Management.
 */
export const ToolsExtractionStep: StepDefinition = {
  id: TOOLS_EXTRACTION_STEP_ID,
  name: "Tools and Frameworks Extraction",
  order: 1,
  description: "Extracts technologies, tools, frameworks, and technical requirements from the job description.",
  dependsOn: [],
  requiresPrompt: true,
  variables: [
    { name: "JOB_TITLE", description: "The job title entered for this run." },
    { name: "JOB_DESCRIPTION", description: "The job description entered for this run." },
  ],

  contract: ToolsExtractionContract,

  execute(ctx) {
    return runPromptStep(
      TOOLS_EXTRACTION_STEP_ID,
      { JOB_TITLE: ctx.jobTitle, JOB_DESCRIPTION: ctx.jobDescription },
      ctx,
      ToolsExtractionContract,
    );
  },

  async persist(db, processingId, output) {
    await saveExtractedTools(db, processingId, output);
  },
};
