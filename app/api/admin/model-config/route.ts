import { requireAdmin } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { listStepModels, updateStepModels } from "@/services/settings/ModelConfigService";

/** Admin-only: the per-step LLM model configuration used by the generate pipeline. */
export const GET = handle("api/admin/model-config", async () => {
  await requireAdmin();
  return json({ steps: await listStepModels() });
});

/** Admin-only: save the model for each step. Body: { models: { [stepId]: model } }. */
export const PUT = handle("api/admin/model-config", async (request: Request) => {
  await requireAdmin();
  return json({ steps: await updateStepModels(await readJson(request)) });
});
