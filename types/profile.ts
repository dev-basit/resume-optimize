/** The two supported UI themes. `null` means the user has not chosen yet. */
export type ThemePreference = "dark" | "light";

export interface Profile {
  id: string;
  username: string;
  /** Parsed centralized profile_info_json (schema defined by the user). */
  profileInfo: unknown;
  /** Saved UI theme, or null until the user makes their first selection. */
  themePreference: ThemePreference | null;
  createdAt: string;
  updatedAt: string;
}
