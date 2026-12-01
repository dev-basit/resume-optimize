import { clearSessionCookie, getSessionToken } from "@/lib/auth/session";
import { handle } from "@/lib/http";
import { destroySession } from "@/services/auth/AuthService";

export const POST = handle("api/auth/logout", async () => {
  destroySession(await getSessionToken());
  await clearSessionCookie();
  return new Response(null, { status: 204 });
});
