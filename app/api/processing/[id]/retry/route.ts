import { after } from "next/server";
import { requireProfile } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";
import { runPipeline } from "@/services/processing/ProcessingPipeline";
import { retryProcessing } from "@/services/processing/ProcessingService";

export const maxDuration = 300;

/** Continue a failed run from its first unfinished step; completed steps are kept. */
export const POST = handle("api/processing/[id]/retry", async (_req: Request, ctx: RouteContext<"/api/processing/[id]/retry">) => {
  const profile = await requireProfile();
  const { id } = await ctx.params;
  const run = await retryProcessing(profile, id);
  after(() => runPipeline(run.id, profile.id));
  return json({ run }, 202);
});
