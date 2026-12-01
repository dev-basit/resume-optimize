import { requireProfile } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { createProfile, listProfiles } from "@/services/profiles/ProfileService";

export const GET = handle("api/profiles", async () => {
  await requireProfile();
  return json({ profiles: listProfiles() });
});

export const POST = handle("api/profiles", async (request: Request) => {
  await requireProfile();
  const profile = createProfile(await readJson(request, 1_000_000));
  return json({ profile }, 201);
});
