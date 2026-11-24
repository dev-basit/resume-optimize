import { AppError } from "@/lib/errors";
import { handle, json, readJson } from "@/lib/http";
import { deletePrompt, getPrompt, setPromptEnabled, updatePrompt } from "@/services/prompts/PromptService";

type Ctx = RouteContext<"/api/prompts/[id]">;

export const GET = handle("api/prompts/[id]", async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  return json({ prompt: getPrompt(id) });
});

/** Full update (name, description, step, content, expected output, enabled). */
export const PUT = handle("api/prompts/[id]", async (request: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  return json({ prompt: updatePrompt(id, await readJson(request)) });
});

/** Enable/disable only: { "enabled": boolean } */
export const PATCH = handle("api/prompts/[id]", async (request: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const body = (await readJson(request)) as { enabled?: unknown };
  if (typeof body?.enabled !== "boolean") {
    throw new AppError("VALIDATION_ERROR", "Provide { \"enabled\": true | false }.", 400);
  }
  return json({ prompt: setPromptEnabled(id, body.enabled) });
});

export const DELETE = handle("api/prompts/[id]", async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  deletePrompt(id);
  return new Response(null, { status: 204 });
});
