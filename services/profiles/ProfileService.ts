import "server-only";
import { randomUUID } from "node:crypto";
import { hashPassword } from "@/lib/auth/password";
import { getDb, nowIso } from "@/lib/database/db";
import { AppError, notFound } from "@/lib/errors";
import { normalizeJsonText, parseJson } from "@/lib/jsonValue";
import type { Profile } from "@/types/profile";

interface ProfileRow {
  id: string;
  username: string;
  password_hash: string;
  profile_info_json: string;
  created_at: string;
  updated_at: string;
}

const MAX_JSON_CHARS = 200_000;

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    username: row.username,
    profileInfo: parseJson(row.profile_info_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validateUsername(raw: unknown): string {
  const username = typeof raw === "string" ? raw.trim() : "";
  if (!username) throw new AppError("VALIDATION_ERROR", "Enter a username.", 400, { username: "Enter a username." });
  if (username.length > 60) throw new AppError("VALIDATION_ERROR", "Username is too long (max 60).", 400, { username: "Too long." });
  if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
    throw new AppError("VALIDATION_ERROR", "Username may use letters, numbers, dot, underscore and dash only.", 400, {
      username: "Invalid characters.",
    });
  }
  return username;
}

function validatePassword(raw: unknown): string {
  const password = typeof raw === "string" ? raw : "";
  if (password.length < 4) throw new AppError("VALIDATION_ERROR", "Password must be at least 4 characters.", 400, { password: "At least 4 characters." });
  if (password.length > 200) throw new AppError("VALIDATION_ERROR", "Password is too long.", 400, { password: "Too long." });
  return password;
}

function validateProfileInfo(raw: unknown): string {
  const text = normalizeJsonText(raw, "profileInfo");
  if (text.length > MAX_JSON_CHARS) throw new AppError("VALIDATION_ERROR", "Profile JSON is too large.", 400);
  return text;
}

function uniqueUsername(error: unknown, username: string): unknown {
  if (error instanceof Error && /UNIQUE/i.test(error.message)) {
    return new AppError("CONFLICT", `The username “${username}” is already taken.`, 409, { username: "Already taken." });
  }
  return error;
}

export function listProfiles(): Profile[] {
  const rows = getDb().prepare("SELECT * FROM profiles ORDER BY username COLLATE NOCASE").all() as unknown as ProfileRow[];
  return rows.map(toProfile);
}

export function getProfile(id: string): Profile {
  const row = getDb().prepare("SELECT * FROM profiles WHERE id = ?").get(id) as ProfileRow | undefined;
  if (!row) throw notFound("Profile");
  return toProfile(row);
}

/** Internal: credentials for authentication (never returned to the client). */
export function getCredentials(username: string): { id: string; passwordHash: string } | null {
  const row = getDb().prepare("SELECT id, password_hash FROM profiles WHERE username = ?").get(username) as
    | { id: string; password_hash: string }
    | undefined;
  return row ? { id: row.id, passwordHash: row.password_hash } : null;
}

/** The raw profile_info_json text for a profile (used at generation time). */
export function getProfileInfoJson(id: string): string {
  const row = getDb().prepare("SELECT profile_info_json FROM profiles WHERE id = ?").get(id) as
    | { profile_info_json: string }
    | undefined;
  return row?.profile_info_json ?? "{}";
}

export function createProfile(raw: unknown): Profile {
  const input = (raw ?? {}) as Record<string, unknown>;
  const username = validateUsername(input.username);
  const password = validatePassword(input.password);
  const profileInfo = validateProfileInfo(input.profileInfo);
  const id = randomUUID();
  const now = nowIso();
  try {
    getDb()
      .prepare(
        `INSERT INTO profiles (id, username, password_hash, profile_info_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, username, hashPassword(password), profileInfo, now, now);
  } catch (error) {
    throw uniqueUsername(error, username);
  }
  return getProfile(id);
}

export function updateProfile(id: string, raw: unknown): Profile {
  const existing = getProfile(id);
  const input = (raw ?? {}) as Record<string, unknown>;
  const username = input.username === undefined ? existing.username : validateUsername(input.username);
  const profileInfo = input.profileInfo === undefined ? undefined : validateProfileInfo(input.profileInfo);
  const now = nowIso();
  try {
    if (profileInfo === undefined) {
      getDb().prepare("UPDATE profiles SET username = ?, updated_at = ? WHERE id = ?").run(username, now, id);
    } else {
      getDb()
        .prepare("UPDATE profiles SET username = ?, profile_info_json = ?, updated_at = ? WHERE id = ?")
        .run(username, profileInfo, now, id);
    }
  } catch (error) {
    throw uniqueUsername(error, username);
  }
  // Password is only changed when a non-empty value is supplied.
  if (typeof input.password === "string" && input.password !== "") {
    const password = validatePassword(input.password);
    getDb().prepare("UPDATE profiles SET password_hash = ?, updated_at = ? WHERE id = ?").run(hashPassword(password), nowIso(), id);
  }
  return getProfile(id);
}

export function deleteProfile(id: string): void {
  const { count } = getDb().prepare("SELECT COUNT(*) AS count FROM profiles").get() as { count: number };
  if (count <= 1) throw new AppError("INVALID_STATE", "At least one profile must remain.", 409);
  const result = getDb().prepare("DELETE FROM profiles WHERE id = ?").run(id);
  if (result.changes === 0) throw notFound("Profile");
}
