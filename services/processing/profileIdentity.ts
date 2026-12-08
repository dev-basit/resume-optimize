import "server-only";
import { AppError } from "@/lib/errors";
import { parseJson } from "@/lib/jsonValue";
import { getProfileInfoJson } from "@/services/profiles/ProfileService";

/**
 * The candidate identity (name, title, contact details) taken from the signed-in
 * profile's centralized profile JSON. It is the single source of truth for who
 * the tailored resume and cover letter are about: the AI output is overwritten
 * with it, so a name copied from a base template can never leak into a document.
 */
export interface ProfileIdentity {
  name: string;
  title: string;
  email: string;
  phone: string;
  linkedin: string;
  github: string;
  website: string;
  medium: string;
}

type IdentityField = keyof ProfileIdentity;

/** Accepted key spellings per field (compared case/format-insensitively). */
const FIELD_ALIASES: Record<IdentityField, string[]> = {
  name: ["name", "full_name", "candidate_name"],
  title: ["title", "professional_title", "headline", "job_title"],
  email: ["email", "email_address"],
  phone: ["phone", "phone_number", "mobile", "contact_number"],
  linkedin: ["linkedin", "linkedin_url", "linkedin_profile"],
  github: ["github", "github_url", "github_profile"],
  website: ["website", "portfolio", "website_url", "portfolio_url"],
  medium: ["medium", "medium_url"],
};

const FIELDS = Object.keys(FIELD_ALIASES) as IdentityField[];

/** Nested objects in the profile JSON that may hold the identity fields. */
const CONTAINER_KEYS = ["personal_info", "personal_information", "personal_details", "basics", "contact", "contact_info", "profile"];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** The actual key in `obj` matching any of `candidates` loosely, or undefined. */
function findKey(obj: Record<string, unknown>, candidates: string[]): string | undefined {
  const want = new Set(candidates.map(norm));
  return Object.keys(obj).find((k) => want.has(norm(k)));
}

function stringAt(obj: Record<string, unknown>, candidates: string[]): string {
  const key = findKey(obj, candidates);
  const value = key === undefined ? undefined : obj[key];
  return typeof value === "string" ? value.trim() : "";
}

/** Read the identity from a parsed profile JSON (root level first, then nested containers). */
function readIdentity(profileInfo: unknown): ProfileIdentity {
  const root = asRecord(profileInfo) ?? {};
  const sources = [root];
  for (const k of CONTAINER_KEYS) {
    const key = findKey(root, [k]);
    const nested = key === undefined ? null : asRecord(root[key]);
    if (nested) sources.push(nested);
  }
  const identity = {} as ProfileIdentity;
  for (const field of FIELDS) {
    identity[field] = "";
    for (const src of sources) {
      const value = stringAt(src, FIELD_ALIASES[field]);
      if (value) {
        identity[field] = value;
        break;
      }
    }
  }
  return identity;
}

/**
 * Validate the signed-in profile's JSON and return its identity. Throws a
 * user-facing error when the JSON is missing, not an object, or has no name.
 */
export function requireProfileIdentity(profileInfo: unknown): ProfileIdentity {
  const root = asRecord(profileInfo);
  if (!root || Object.keys(root).length === 0) {
    throw new AppError(
      "PROFILE_INFO_MISSING",
      "Your profile JSON is empty. Add your profile information (including your name) before generating documents.",
      422,
    );
  }
  const identity = readIdentity(root);
  if (!identity.name) {
    throw new AppError(
      "PROFILE_INFO_INVALID",
      "Your profile JSON has no name. Add a \"name\" field (top level or under \"Personal Info\") before generating documents.",
      422,
    );
  }
  return identity;
}

/** Load and validate a profile's identity by id (for checks before a run starts). */
export async function assertProfileIdentity(profileId: string | null | undefined): Promise<ProfileIdentity> {
  if (!profileId) {
    throw new AppError("PROFILE_INFO_MISSING", "No signed-in profile is linked to this run.", 422);
  }
  return requireProfileIdentity(parseJson(await getProfileInfoJson(profileId)));
}

/**
 * Write the identity onto `target` in place. Existing keys keep their own
 * spelling; empty identity values never overwrite. Name and title are added
 * under `fallbackKey(field)` if the template lacks them; contact
 * fields are only overwritten where the template already has a key, so the
 * document's layout is not changed.
 */
function applyIdentity(
  target: Record<string, unknown>,
  identity: ProfileIdentity,
  fallbackKey: (field: IdentityField) => string,
): void {
  for (const field of FIELDS) {
    const value = identity[field];
    if (!value) continue;
    const key = findKey(target, FIELD_ALIASES[field]);
    if (key !== undefined) target[key] = value;
    else if (field === "name" || field === "title") target[fallbackKey(field)] = value;
  }
}

/** The tailored resume's "Personal Info" object, or null. */
function resumePersonalInfo(resume: unknown): Record<string, unknown> | null {
  const root = asRecord(resume);
  if (!root) return null;
  const key = findKey(root, ["Personal Info", "personal_info"]);
  return key === undefined ? null : asRecord(root[key]);
}

/**
 * Overwrite the tailored resume's "Personal Info" with the profile identity.
 * The professional title is left as tailored to the job.
 */
export function applyIdentityToResume(output: unknown, identity: ProfileIdentity): unknown {
  const root = asRecord(output);
  if (!root) return output;
  const infoKey = findKey(root, ["Personal Info", "personal_info"]) ?? "Personal Info";
  const info = asRecord(root[infoKey]) ?? {};
  applyIdentity(info, { ...identity, title: "" }, (f) => f);
  root[infoKey] = info;
  return root;
}

/**
 * Overwrite the tailored cover letter's top-level identity fields with the
 * profile identity. The title follows the tailored resume (so both documents
 * match), falling back to the profile's title.
 */
export function applyIdentityToCoverLetter(output: unknown, identity: ProfileIdentity, tailoredResume: unknown): unknown {
  const root = asRecord(output);
  if (!root) return output;
  const info = resumePersonalInfo(tailoredResume);
  const resumeTitle = info ? stringAt(info, FIELD_ALIASES.title) : "";
  applyIdentity(root, { ...identity, title: resumeTitle || identity.title }, (f) => f.charAt(0).toUpperCase() + f.slice(1));
  return root;
}
