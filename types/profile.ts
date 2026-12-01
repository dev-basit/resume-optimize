export interface Profile {
  id: string;
  username: string;
  /** Parsed centralized profile_info_json (schema defined by the user). */
  profileInfo: unknown;
  createdAt: string;
  updatedAt: string;
}
