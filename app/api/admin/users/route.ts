import { requireAdmin } from "@/lib/auth/session";
import { handle, json } from "@/lib/http";
import { listUsers } from "@/services/admin/AdminService";

/** Admin-only: all users with their roles (role overview + user selector). */
export const GET = handle("api/admin/users", async () => {
  await requireAdmin();
  return json({ users: await listUsers() });
});
