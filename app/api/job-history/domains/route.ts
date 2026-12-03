import { requireProfile } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";
import { listJobHistoryDomains } from "@/services/jobHistory/JobHistoryService";

/**
 * Distinct engineering domains available to the signed-in user, for the Job
 * History domain filter. Scoped like the listing: business developers only see
 * domains from their own runs; admins see all.
 */
export const GET = handle("api/job-history/domains", async () => {
  const profile = await requireProfile();
  return json({ domains: await listJobHistoryDomains(profile) });
});
