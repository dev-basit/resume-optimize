/** The two supported UI themes. `null` means the user has not chosen yet. */
export type ThemePreference = "dark" | "light";

/** The two access roles. */
export type Role = "admin" | "business_developer";

export interface Profile {
  id: string;
  username: string;
  /** Parsed centralized profile_info_json (schema defined by the user). */
  profileInfo: unknown;
  /** Saved UI theme, or null until the user makes their first selection. */
  themePreference: ThemePreference | null;
  /** Access role (defaults to business_developer). */
  role: Role;
  createdAt: string;
  updatedAt: string;
}
