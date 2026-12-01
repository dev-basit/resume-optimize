import { requireProfile } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";

export const GET = handle("api/auth/me", async () => {
  const profile = await requireProfile();
  return json({ profile });
});
