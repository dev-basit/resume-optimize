import { setSessionCookie } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { login } from "@/services/auth/AuthService";

export const POST = handle("api/auth/login", async (request: Request) => {
  const body = (await readJson(request)) as { username?: unknown; password?: unknown };
  const { token, profile } = await login(body?.username, body?.password);
  await setSessionCookie(token);
  return json({ profile });
});
