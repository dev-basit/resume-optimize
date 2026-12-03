import { requireAdmin } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { createPrompt, getStepReadiness, listPrompts } from "@/services/prompts/PromptService";

/** List prompts together with the registered steps and their readiness. */
export const GET = handle("api/prompts", async () => {
  await requireAdmin();
  return json({ prompts: await listPrompts(), steps: await getStepReadiness() });
});

export const POST = handle("api/prompts", async (request: Request) => {
  await requireAdmin();
  const prompt = await createPrompt(await readJson(request));
  return json({ prompt }, 201);
});
