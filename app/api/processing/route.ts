import { after } from "next/server";
import { handle, json, readJson } from "@/lib/http";
import { getStepReadiness } from "@/services/prompts/PromptService";
import { runPipeline } from "@/services/processing/ProcessingPipeline";
import { checkPreconditions, listProcessing, startProcessing } from "@/services/processing/ProcessingService";

// Steps run after the response is sent; allow time for several model calls.
export const maxDuration = 300;

/** Recent runs plus whether processing can start (prompts + AI configuration). */
export const GET = handle("api/processing", () =>
  json({ runs: listProcessing(), steps: getStepReadiness(), problems: checkPreconditions() }),
);

/**
 * Start processing { jobTitle, jobDescription }. Returns the created run immediately and
 * executes the steps in the background; poll GET /api/processing/[id].
 */
export const POST = handle("api/processing", async (request: Request) => {
  const body = (await readJson(request)) as { jobTitle?: unknown; jobDescription?: unknown };
  const run = startProcessing({ jobTitle: body?.jobTitle, jobDescription: body?.jobDescription });
  after(() => runPipeline(run.id));
  return json({ run }, 202);
});
