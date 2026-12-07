import { requireAdmin } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { listFollowUpSettings, updateFollowUpSettings } from "@/services/settings/FollowUpSettingsService";

/** Admin-only: the configurable follow-up intervals (days) for the Follow Dates tab. */
export const GET = handle("api/admin/follow-up-settings", async () => {
  await requireAdmin();
  return json({ settings: await listFollowUpSettings() });
});

/** Admin-only: save the follow-up intervals. Body: { settings: { "1": days, …, "4": days } }. */
export const PUT = handle("api/admin/follow-up-settings", async (request: Request) => {
  await requireAdmin();
  return json({ settings: await updateFollowUpSettings(await readJson(request)) });
});
