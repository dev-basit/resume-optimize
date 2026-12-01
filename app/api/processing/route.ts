import { after } from "next/server";
import { requireProfile } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { getStepReadiness } from "@/services/prompts/PromptService";
import { runPipeline } from "@/services/processing/ProcessingPipeline";
import { checkPreconditions, listProcessing, startProcessing } from "@/services/processing/ProcessingService";

// Steps run after the response is sent; allow time for several model calls.
export const maxDuration = 300;

/** Recent runs plus whether processing can start (prompts + AI configuration). */
export const GET = handle("api/processing", async () => {
  await requireProfile();
  return json({ runs: await listProcessing(), steps: await getStepReadiness(), problems: await checkPreconditions() });
});

/**
 * Start processing { jobTitle, jobDescription, jobUrl }. The run is linked to the
 * signed-in profile (its centralized JSON feeds Steps 3 and 4). Returns the
 * created run immediately and executes the steps in the background.
 */
export const POST = handle("api/processing", async (request: Request) => {
  const profile = await requireProfile();
  const body = (await readJson(request)) as { jobTitle?: unknown; jobDescription?: unknown; jobUrl?: unknown };
  const run = await startProcessing({
    jobTitle: body?.jobTitle,
    jobDescription: body?.jobDescription,
    jobUrl: body?.jobUrl,
    profileId: profile.id,
  });
  after(() => runPipeline(run.id));
  return json({ run }, 202);
});
