import { requireProfile } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";
import { FOLLOW_UP_QUEUE_PAGE_SIZE, getFollowUpQueue } from "@/services/jobHistory/FollowUpQueueService";
import type { Role } from "@/types/profile";

/**
 * Jobs whose Nth follow-up is currently pending, for the Follow-Up screen's four
 * tabs. `?number=1..4` selects the tab. Business developers receive only their
 * own jobs; admins receive all and may narrow by creator role with
 * `?userType=admin|business_developer`. The user-type filter is honoured only
 * for admins — a business developer's value is ignored. Ownership/scope is
 * always derived from the session.
 */
export const GET = handle("api/follow-up", async (request: Request) => {
  const profile = await requireProfile();
  const params = new URL(request.url).searchParams;

  const n = Number(params.get("number"));
  const followUpNumber = [1, 2, 3, 4].includes(n) ? n : 1;
  const sort = params.get("sort") === "oldest" ? "oldest" : "newest";
  const page = Number(params.get("page"));
  const rawType = params.get("userType");
  const userType: Role | null =
    profile.role === "admin" && (rawType === "admin" || rawType === "business_developer") ? rawType : null;

  const result = await getFollowUpQueue(profile, {
    followUpNumber,
    userType,
    sort,
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: FOLLOW_UP_QUEUE_PAGE_SIZE,
  });
  return json(result);
});
