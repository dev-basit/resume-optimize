import { AppError } from "@/lib/errors";

/**
 * The profile, base resume, and base cover letter JSONs are managed by the user
 * with their own fixed schema, so the app treats them as opaque JSON blobs: it
 * only checks that the text parses as JSON and stores it verbatim.
 */
export function normalizeJsonText(raw: unknown, field = "JSON"): string {
  if (raw === undefined || raw === null) return "{}";
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text) return "{}";
    try {
      JSON.parse(text);
    } catch {
      throw new AppError("VALIDATION_ERROR", `${field} must be valid JSON.`, 400, { [field]: "Enter valid JSON." });
    }
    return text;
  }
  if (typeof raw === "object") return JSON.stringify(raw);
  throw new AppError("VALIDATION_ERROR", `${field} must be a JSON object.`, 400);
}

/** Parse stored JSON text back to a value, falling back to an empty object. */
export function parseJson(text: string | null): unknown {
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
