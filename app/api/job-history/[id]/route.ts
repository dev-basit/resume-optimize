import { requireProfile } from "@/lib/auth/session";
import { handle } from "@/lib/http";
import { softDeleteJobHistory } from "@/services/jobHistory/JobHistoryService";

type Ctx = RouteContext<"/api/job-history/[id]">;

/**
 * Soft-delete a job from Job History: the record is flagged as deleted (its data
 * and follow-up records are preserved), not removed. Scoped to the owner for
 * business developers; admins may delete any job.
 */
export const DELETE = handle("api/job-history/[id]", async (_req: Request, ctx: Ctx) => {
  const profile = await requireProfile();
  const { id } = await ctx.params;
  await softDeleteJobHistory(profile, id);
  return new Response(null, { status: 204 });
});
