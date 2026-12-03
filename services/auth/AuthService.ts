import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { verifyPassword } from "@/lib/auth/password";
import { nowIso, prisma } from "@/lib/database/prisma";
import { AppError } from "@/lib/errors";
import { getCredentials, getProfile } from "@/services/profiles/ProfileService";
import type { Profile } from "@/types/profile";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/** Only the hash of a session token is stored; the raw token lives in the cookie. */
function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(profileId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  await prisma.session.create({
    data: {
      id: tokenHash(token),
      profileId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
    },
  });
  return token;
}

export async function login(usernameRaw: unknown, passwordRaw: unknown): Promise<{ token: string; profile: Profile }> {
  const username = typeof usernameRaw === "string" ? usernameRaw.trim() : "";
  const password = typeof passwordRaw === "string" ? passwordRaw : "";
  const invalid = new AppError("INVALID_CREDENTIALS", "Incorrect username or password.", 401);
  if (!username || !password) throw invalid;
  const credentials = await getCredentials(username);
  if (!credentials || !verifyPassword(password, credentials.passwordHash)) throw invalid;
  const token = await createSession(credentials.id);
  return { token, profile: await getProfile(credentials.id) };
}

export async function getProfileByToken(token: string | undefined | null): Promise<Profile | null> {
  if (!token) return null;
  const row = await prisma.session.findUnique({ where: { id: tokenHash(token) }, select: { profileId: true, expiresAt: true } });
  if (!row) return null;
  if (new Date(row.expiresAt).getTime() < Date.now()) {
    await destroySession(token);
    return null;
  }
  try {
    return await getProfile(row.profileId);
  } catch {
    return null;
  }
}

export async function destroySession(token: string | undefined | null): Promise<void> {
  if (!token) return;
  await prisma.session.deleteMany({ where: { id: tokenHash(token) } });
}

/** Invalidate every session for a profile (logs the user out of all devices). */
export async function destroyAllSessions(profileId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { profileId } });
}
