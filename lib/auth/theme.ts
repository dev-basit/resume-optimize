import "server-only";
import { getCurrentProfile } from "@/lib/auth/session";
import type { ThemePreference } from "@/types/profile";

/** Existing users (and signed-out visitors) default to dark until they choose. */
export const DEFAULT_THEME: ThemePreference = "dark";

export interface ResolvedTheme {
  /** The theme to apply right now (preference, or the default when unset). */
  theme: ThemePreference;
  /** The raw saved preference; null means "first-time, show the chooser". */
  preference: ThemePreference | null;
}

/**
 * Resolve the signed-in user's theme at request time so the root layout can
 * render the correct `dark`/light class in the initial HTML (no flicker).
 * Falls back to the default for signed-out visitors or if the database is
 * briefly unavailable — the UI must still render.
 */
export async function resolveTheme(): Promise<ResolvedTheme> {
  try {
    const profile = await getCurrentProfile();
    const preference = profile?.themePreference ?? null;
    return { theme: preference ?? DEFAULT_THEME, preference };
  } catch {
    return { theme: DEFAULT_THEME, preference: null };
  }
}
