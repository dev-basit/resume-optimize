import { requireProfile } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";
import { JOB_HISTORY_DEFAULT_PAGE_SIZE, listJobHistory } from "@/services/jobHistory/JobHistoryService";

/**
 * A page of job-processing history for the signed-in user. Business developers
 * receive only their own runs; admins receive all runs and may narrow to one
 * owner with `?bd=<profileId>`. The owner filter is honoured only for admins —
 * a business developer's `bd` parameter is ignored, so it cannot be used to read
 * another user's records. Ownership is always derived from the session.
 */
export const GET = handle("api/job-history", async (request: Request) => {
  const profile = await requireProfile();
  const params = new URL(request.url).searchParams;

  const page = Number(params.get("page"));
  const pageSize = Number(params.get("pageSize"));
  const sort = params.get("sort") === "oldest" ? "oldest" : "newest";
  const profileId = profile.role === "admin" ? params.get("bd") || null : null;

  const result = await listJobHistory(profile, {
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: Number.isFinite(pageSize) && pageSize > 0 ? pageSize : JOB_HISTORY_DEFAULT_PAGE_SIZE,
    profileId,
    sort,
    search: params.get("q") || undefined,
    domain: params.get("domain") || undefined,
    from: params.get("from") || undefined,
    to: params.get("to") || undefined,
  });
  return json(result);
});
