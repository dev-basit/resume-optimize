import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { verifyPassword } from "@/lib/auth/password";
import { getDb } from "@/lib/database/db";
import { AppError } from "@/lib/errors";
import { getCredentials, getProfile } from "@/services/profiles/ProfileService";
import type { Profile } from "@/types/profile";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/** Only the hash of a session token is stored; the raw token lives in the cookie. */
function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createSession(profileId: string): string {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  getDb()
    .prepare("INSERT INTO sessions (id, profile_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(tokenHash(token), profileId, new Date(now).toISOString(), new Date(now + SESSION_TTL_MS).toISOString());
  return token;
}

export function login(usernameRaw: unknown, passwordRaw: unknown): { token: string; profile: Profile } {
  const username = typeof usernameRaw === "string" ? usernameRaw.trim() : "";
  const password = typeof passwordRaw === "string" ? passwordRaw : "";
  const invalid = new AppError("INVALID_CREDENTIALS", "Incorrect username or password.", 401);
  if (!username || !password) throw invalid;
  const credentials = getCredentials(username);
  if (!credentials || !verifyPassword(password, credentials.passwordHash)) throw invalid;
  const token = createSession(credentials.id);
  return { token, profile: getProfile(credentials.id) };
}

export function getProfileByToken(token: string | undefined | null): Profile | null {
  if (!token) return null;
  const row = getDb().prepare("SELECT profile_id, expires_at FROM sessions WHERE id = ?").get(tokenHash(token)) as
    | { profile_id: string; expires_at: string }
    | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    destroySession(token);
    return null;
  }
  try {
    return getProfile(row.profile_id);
  } catch {
    return null;
  }
}

export function destroySession(token: string | undefined | null): void {
  if (!token) return;
  getDb().prepare("DELETE FROM sessions WHERE id = ?").run(tokenHash(token));
}
