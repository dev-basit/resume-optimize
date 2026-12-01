import { requireProfile } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { deleteProfile, getProfile, updateProfile } from "@/services/profiles/ProfileService";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle("api/profiles/[id]", async (_req: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  return json({ profile: await getProfile(id) });
});

export const PUT = handle("api/profiles/[id]", async (request: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  return json({ profile: await updateProfile(id, await readJson(request, 1_000_000)) });
});

export const DELETE = handle("api/profiles/[id]", async (_req: Request, ctx: Ctx) => {
  await requireProfile();
  const { id } = await ctx.params;
  await deleteProfile(id);
  return new Response(null, { status: 204 });
});
