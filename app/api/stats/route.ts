import { requireProfile } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";
import { getStats } from "@/services/stats/StatsService";

/**
 * Analytics for the Stats dashboard, scoped to the signed-in user. Business
 * developers receive only their own resume-generation stats; admins receive all
 * and may narrow to one owner with `?bd=<profileId>`. The owner filter is
 * honoured only for admins — a business developer's `bd` parameter is ignored,
 * so it can never be used to read another user's analytics. Date range is
 * `?from=YYYY-MM-DD&to=YYYY-MM-DD` (inclusive, UTC day boundaries).
 */
export const GET = handle("api/stats", async (request: Request) => {
  const profile = await requireProfile();
  const params = new URL(request.url).searchParams;
  const profileId = profile.role === "admin" ? params.get("bd") || null : null;

  const result = await getStats(profile, {
    from: params.get("from") || undefined,
    to: params.get("to") || undefined,
    profileId,
  });
  return json(result);
});
