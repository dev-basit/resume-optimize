import "server-only";
import { hashPassword } from "@/lib/auth/password";
import { nowIso, prisma } from "@/lib/database/prisma";
import { notFound } from "@/lib/errors";
import { destroyAllSessions } from "@/services/auth/AuthService";
import { toRole, validatePassword } from "@/services/profiles/ProfileService";
import type { Role } from "@/types/profile";

export interface AdminUser {
  id: string;
  username: string;
  role: Role;
}

/** All users with their roles (for the admin role overview and user selector). */
export async function listUsers(): Promise<AdminUser[]> {
  const rows = await prisma.profile.findMany({ select: { id: true, username: true, role: true } });
  return rows
    .map((r) => ({ id: r.id, username: r.username, role: toRole(r.role) }))
    .sort((a, b) => a.username.toLowerCase().localeCompare(b.username.toLowerCase()));
}

/**
 * Set a user's password (hashed with the existing scheme) and invalidate all of
 * their sessions, forcing a re-login everywhere — including when an admin
 * changes their own password.
 */
export async function setUserPassword(id: string, rawPassword: unknown): Promise<void> {
  const password = validatePassword(rawPassword);
  const result = await prisma.profile.updateMany({
    where: { id },
    data: { passwordHash: hashPassword(password), updatedAt: nowIso() },
  });
  if (result.count === 0) throw notFound("User");
  await destroyAllSessions(id);
}
