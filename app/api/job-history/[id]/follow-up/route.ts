import { requireProfile } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { handle, json, readJson } from "@/lib/http";
import { getJobFollowUpDetails, setJobFollowUpEnabled } from "@/services/jobHistory/JobFollowUpService";

type Ctx = RouteContext<"/api/job-history/[id]/follow-up">;

/** The follow-up modal payload for one job: its switch plus contacts and attempts. */
export const GET = handle("api/job-history/[id]/follow-up", async (_req: Request, ctx: Ctx) => {
  const profile = await requireProfile();
  const { id } = await ctx.params;
  return json({ details: await getJobFollowUpDetails(profile, id) });
});

/** Toggle follow-up tracking on/off for a job: { "followUp": boolean }. */
export const PATCH = handle("api/job-history/[id]/follow-up", async (request: Request, ctx: Ctx) => {
  const profile = await requireProfile();
  const { id } = await ctx.params;
  const body = (await readJson(request)) as { followUp?: unknown };
  if (typeof body?.followUp !== "boolean") {
    throw new AppError("VALIDATION_ERROR", 'Provide { "followUp": true | false }.', 400);
  }
  return json(await setJobFollowUpEnabled(profile, id, body.followUp));
});
