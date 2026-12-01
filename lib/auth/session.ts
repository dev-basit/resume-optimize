import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { AppError } from "@/lib/errors";
import { getProfileByToken } from "@/services/auth/AuthService";
import type { Profile } from "@/types/profile";

export const SESSION_COOKIE = "ro_session";
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export async function getSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** Set the session cookie (only valid inside a Route Handler or Server Action). */
export async function setSessionCookie(token: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/** The signed-in profile, or null. Safe to call from server components and routes. */
export async function getCurrentProfile(): Promise<Profile | null> {
  return getProfileByToken(await getSessionToken());
}

/** The signed-in profile, or a 401 AppError. Always runs at request time. */
export async function requireProfile(): Promise<Profile> {
  // Authed routes are never prerendered (they read the session cookie).
  await connection();
  const profile = await getCurrentProfile();
  if (!profile) throw new AppError("UNAUTHORIZED", "You must sign in to do that.", 401);
  return profile;
}
