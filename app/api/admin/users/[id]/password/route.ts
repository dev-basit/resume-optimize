import { requireAdmin } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { setUserPassword } from "@/services/admin/AdminService";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Admin-only: set a user's password and log them out of every session. Works for
 * any user, including the admin's own account (which then requires a re-login).
 */
export const POST = handle("api/admin/users/[id]/password", async (request: Request, ctx: Ctx) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const body = (await readJson(request)) as { password?: unknown };
  await setUserPassword(id, body?.password);
  return json({ ok: true });
});
