import { handle, json, readJson } from "@/lib/http";
import { MAX_RESUME_CHARS } from "@/lib/validation";
import { deleteResume, getResume, updateResume } from "@/services/resumes/ResumeService";

type Ctx = RouteContext<"/api/resumes/[id]">;

export const GET = handle("api/resumes/[id]", async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  return json({ resume: await getResume(id) });
});

export const PUT = handle("api/resumes/[id]", async (request: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  return json({ resume: await updateResume(id, await readJson(request, MAX_RESUME_CHARS * 4 + 16 * 1024)) });
});

export const DELETE = handle("api/resumes/[id]", async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  await deleteResume(id);
  return new Response(null, { status: 204 });
});
