import { requireProfile } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { getThemePreference, updateThemePreference } from "@/services/profiles/ProfileService";

// Theme is always scoped to the signed-in profile (requireProfile → profile.id),
// so a user can only ever read or change their own preference.

export const GET = handle("api/auth/theme", async () => {
  const profile = await requireProfile();
  return json({ theme: await getThemePreference(profile.id) });
});

export const PATCH = handle("api/auth/theme", async (request: Request) => {
  const profile = await requireProfile();
  const body = (await readJson(request)) as { theme?: unknown };
  const theme = await updateThemePreference(profile.id, body?.theme);
  return json({ theme });
});
