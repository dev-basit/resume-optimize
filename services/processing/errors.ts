import "server-only";
import { DatabaseError } from "@/lib/database/db";
import { AppError } from "@/lib/errors";
import { AIError } from "@/services/ai/errors";
import { StepExecutionError } from "./types";

export interface StepFailure {
  code: string;
  /** User-facing message (no raw technical errors). */
  message: string;
  /** Author-facing specifics, e.g. schema validation issues. */
  details: string | null;
  rawResponse?: string;
}

/**
 * Translate any step error into a user-friendly failure, and log technical
 * details server-side (never prompt text, job descriptions, or keys).
 */
export function describeStepFailure(error: unknown, stepId: string): StepFailure {
  const inner = error instanceof StepExecutionError ? error.original : error;

  if (inner instanceof AIError) {
    const cause = inner.cause as { status?: number; name?: string; code?: string | null } | undefined;
    console.error(
      `[processing] step=${stepId} ai_error=${inner.code}${cause?.status ? ` upstream=${cause.status}` : ""}${
        cause?.code ? ` upstream_code=${cause.code}` : ""
      }${cause?.name ? ` cause=${cause.name}` : ""}`,
    );
    if (inner.code === "INVALID_RESPONSE" && inner.details) {
      return {
        code: "SCHEMA_VALIDATION",
        message:
          "The AI response did not match the expected output configured for this step’s prompt, even after a correction attempt.",
        details: inner.details,
        rawResponse: inner.rawResponse,
      };
    }
    return { code: inner.code, message: inner.message, details: null, rawResponse: inner.rawResponse };
  }
  if (inner instanceof AppError) {
    console.warn(`[processing] step=${stepId} app_error=${inner.code}`);
    return { code: inner.code, message: inner.message, details: null };
  }
  if (inner instanceof DatabaseError || (inner instanceof Error && /sqlite|database/i.test(inner.message))) {
    console.error(`[processing] step=${stepId} database_error:`, inner instanceof Error ? inner.message : inner);
    return { code: "DB_ERROR", message: "The step result could not be saved. Please try again.", details: null };
  }
  console.error(
    `[processing] step=${stepId} unexpected_error:`,
    inner instanceof Error ? `${inner.name}: ${inner.message.slice(0, 300)}` : "unknown",
  );
  return { code: "INTERNAL", message: "This step failed unexpectedly. Please try again.", details: null };
}
