import { z } from "zod";

/**
 * Output contracts for steps whose results the application reads and stores.
 * They are enforced in addition to the prompt's own expected output, so the
 * fields the application depends on are always present and well-typed.
 * Contracts never strip fields: the complete response is stored as returned.
 */

const named = z.looseObject({
  name: z.string().trim().min(1, "name must be a non-empty string"),
  score: z.number({ error: "score must be a number" }),
});

/** Step 1: { "job_extracted_tools": [{ "name": string, "score": number }] } (may be empty). */
export const ToolsExtractionContract = z.looseObject({
  job_extracted_tools: z.array(named, { error: "job_extracted_tools must be an array" }),
});

/**
 * Step 2: resume stacks with scores, engineering domain, role specialization,
 * experience years, and frameworks per stack. `experience_years` may be absent
 * or non-numeric; it is normalized to an integer (0 fallback) when saved.
 */
export const StackClassificationContract = z.looseObject({
  resume_stack: z.array(named, { error: "resume_stack must be an array" }),
  engineering_domain: z.string({ error: "engineering_domain must be a string" }),
  role_specialization: z.string({ error: "role_specialization must be a string" }),
  experience_years: z.union([z.number(), z.string(), z.null()]).optional(),
  frameworks: z.record(z.string(), z.array(z.string()), { error: "frameworks must map stack names to string arrays" }),
});

export type ToolsExtractionOutput = z.infer<typeof ToolsExtractionContract>;
export type StackClassificationOutput = z.infer<typeof StackClassificationContract>;

/** Integer years from a number or text ("4", "4+", "3-5 years"); 0 when missing or invalid. */
export function parseExperienceYears(value: unknown): number {
  let n: number;
  if (typeof value === "number") n = value;
  else if (typeof value === "string") n = Number.parseInt(value.match(/-?\d+/)?.[0] ?? "", 10);
  else return 0;
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.trunc(n);
}

/** Integer score (rounded). Non-finite scores become 0. */
export function toIntegerScore(score: number): number {
  return Number.isFinite(score) ? Math.round(score) : 0;
}

/**
 * Deduplicate named entries case-insensitively, keeping the highest score and
 * the original order of first appearance.
 */
export function dedupeNamed(items: { name: string; score: number }[]): { name: string; score: number }[] {
  const byKey = new Map<string, { name: string; score: number; index: number }>();
  items.forEach((item, index) => {
    const name = item.name.trim();
    const key = name.toLowerCase();
    const score = toIntegerScore(item.score);
    const existing = byKey.get(key);
    if (!existing) byKey.set(key, { name, score, index });
    else if (score > existing.score) byKey.set(key, { ...existing, score });
  });
  return [...byKey.values()].sort((a, b) => a.index - b.index).map(({ name, score }) => ({ name, score }));
}

/** Canonical form for matching a stack name to a resume's stack label ("Python Developer" == "python_developer"). */
export function normalizeStackName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}
