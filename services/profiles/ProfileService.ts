import "server-only";
import { randomUUID } from "node:crypto";
import { hashPassword } from "@/lib/auth/password";
import { isUniqueViolation, nowIso, prisma } from "@/lib/database/prisma";
import { AppError, notFound } from "@/lib/errors";
import { normalizeJsonText, parseJson } from "@/lib/jsonValue";
import type { Profile, Role, ThemePreference } from "@/types/profile";

interface ProfileRow {
  id: string;
  username: string;
  profileInfoJson: string;
  themePreference: string | null;
  role: string;
  createdAt: string;
  updatedAt: string;
}

const MAX_JSON_CHARS = 200_000;

/** Narrow a stored theme value to the supported set; anything else is "not chosen". */
function toThemePreference(value: string | null): ThemePreference | null {
  return value === "dark" || value === "light" ? value : null;
}

/** Narrow a stored role; anything unexpected is treated as the default role. */
export function toRole(value: string | null | undefined): Role {
  return value === "admin" ? "admin" : "business_developer";
}

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    username: row.username,
    profileInfo: parseJson(row.profileInfoJson),
    themePreference: toThemePreference(row.themePreference),
    role: toRole(row.role),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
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

export function validatePassword(raw: unknown): string {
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
  if (isUniqueViolation(error)) {
    return new AppError("CONFLICT", `The username “${username}” is already taken.`, 409, { username: "Already taken." });
  }
  return error;
}

export async function listProfiles(): Promise<Profile[]> {
  const rows = await prisma.profile.findMany();
  return rows
    .map(toProfile)
    .sort((a, b) => a.username.toLowerCase().localeCompare(b.username.toLowerCase()));
}

export async function getProfile(id: string): Promise<Profile> {
  const row = await prisma.profile.findUnique({ where: { id } });
  if (!row) throw notFound("Profile");
  return toProfile(row);
}

/** Internal: credentials for authentication (never returned to the client). */
export async function getCredentials(username: string): Promise<{ id: string; passwordHash: string } | null> {
  const row = await prisma.profile.findFirst({
    where: { username: { equals: username, mode: "insensitive" } },
    select: { id: true, passwordHash: true },
  });
  return row ? { id: row.id, passwordHash: row.passwordHash } : null;
}

/** The raw profile_info_json text for a profile (used at generation time). */
export async function getProfileInfoJson(id: string): Promise<string> {
  const row = await prisma.profile.findUnique({ where: { id }, select: { profileInfoJson: true } });
  return row?.profileInfoJson ?? "{}";
}

/** The saved UI theme for a profile, or null if it has never been chosen. */
export async function getThemePreference(id: string): Promise<ThemePreference | null> {
  const row = await prisma.profile.findUnique({ where: { id }, select: { themePreference: true } });
  return toThemePreference(row?.themePreference ?? null);
}

/** Persist the signed-in user's own theme choice (validated to 'dark' | 'light'). */
export async function updateThemePreference(id: string, raw: unknown): Promise<ThemePreference> {
  const theme = toThemePreference(typeof raw === "string" ? raw : null);
  if (!theme) {
    throw new AppError("VALIDATION_ERROR", 'Theme must be "dark" or "light".', 400, { theme: "Choose dark or light." });
  }
  const result = await prisma.profile.updateMany({ where: { id }, data: { themePreference: theme, updatedAt: nowIso() } });
  if (result.count === 0) throw notFound("Profile");
  return theme;
}

export async function createProfile(raw: unknown): Promise<Profile> {
  const input = (raw ?? {}) as Record<string, unknown>;
  const username = validateUsername(input.username);
  const password = validatePassword(input.password);
  const profileInfo = validateProfileInfo(input.profileInfo);
  const now = nowIso();
  try {
    const created = await prisma.profile.create({
      data: { id: randomUUID(), username, passwordHash: hashPassword(password), profileInfoJson: profileInfo, createdAt: now, updatedAt: now },
    });
    return toProfile(created);
  } catch (error) {
    throw uniqueUsername(error, username);
  }
}

export async function updateProfile(id: string, raw: unknown): Promise<Profile> {
  const existing = await getProfile(id);
  const input = (raw ?? {}) as Record<string, unknown>;
  const username = input.username === undefined ? existing.username : validateUsername(input.username);
  const profileInfo = input.profileInfo === undefined ? undefined : validateProfileInfo(input.profileInfo);
  try {
    await prisma.profile.update({
      where: { id },
      data: { username, updatedAt: nowIso(), ...(profileInfo === undefined ? {} : { profileInfoJson: profileInfo }) },
    });
  } catch (error) {
    throw uniqueUsername(error, username);
  }
  // Password is only changed when a non-empty value is supplied.
  if (typeof input.password === "string" && input.password !== "") {
    const password = validatePassword(input.password);
    await prisma.profile.update({ where: { id }, data: { passwordHash: hashPassword(password), updatedAt: nowIso() } });
  }
  return getProfile(id);
}

export async function deleteProfile(id: string): Promise<void> {
  const count = await prisma.profile.count();
  if (count <= 1) throw new AppError("INVALID_STATE", "At least one profile must remain.", 409);
  const result = await prisma.profile.deleteMany({ where: { id } });
  if (result.count === 0) throw notFound("Profile");
}
