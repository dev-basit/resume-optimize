import { handle, json, readJson } from "@/lib/http";
import { createPrompt, getStepReadiness, listPrompts } from "@/services/prompts/PromptService";

/** List prompts together with the registered steps and their readiness. */
export const GET = handle("api/prompts", async () => json({ prompts: await listPrompts(), steps: await getStepReadiness() }));

export const POST = handle("api/prompts", async (request: Request) => {
  const prompt = await createPrompt(await readJson(request));
  return json({ prompt }, 201);
});
