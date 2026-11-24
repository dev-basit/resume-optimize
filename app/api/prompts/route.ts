import { handle, json, readJson } from "@/lib/http";
import { createPrompt, getStepReadiness, listPrompts } from "@/services/prompts/PromptService";

/** List prompts together with the registered steps and their readiness. */
export const GET = handle("api/prompts", () => json({ prompts: listPrompts(), steps: getStepReadiness() }));

export const POST = handle("api/prompts", async (request: Request) => {
  const prompt = createPrompt(await readJson(request));
  return json({ prompt }, 201);
});
