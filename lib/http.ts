import "server-only";
import { unstable_rethrow } from "next/navigation";
import { DatabaseError } from "@/lib/database/db";
import { AppError } from "@/lib/errors";
import { AIError } from "@/services/ai/errors";
import { ResumeParseError } from "@/services/resume/ResumeParser";
import { WorkflowStageError } from "@/services/resume/ResumeWorkflow";
import type { ApiErrorBody, StageId } from "@/types/resume";

export interface PublicError {
  code: string;
  message: string;
  status: number;
  stage?: StageId;
  fields?: Record<string, string>;
}

const STAGE_FAILURE_MESSAGES: Partial<Record<StageId, string>> = {
  pdf: "The PDF documents could not be generated. Please try again.",
};

/**
 * Convert any error into a user-safe shape and log technical details
 * server-side. Never logs document contents, contact details, or API keys.
 */
export function toPublicError(error: unknown, context: string): PublicError {
  let stage: StageId | undefined;
  let inner = error;
  if (error instanceof WorkflowStageError) {
    stage = error.stage;
    inner = error.original;
  }

  if (inner instanceof AIError) {
    const cause = inner.cause as { status?: number; name?: string; code?: string | null } | undefined;
    console.error(
      `[${context}] AI error code=${inner.code}${stage ? ` stage=${stage}` : ""}${
        cause?.status ? ` upstreamStatus=${cause.status}` : ""
      }${cause?.code ? ` upstreamCode=${cause.code}` : ""}${cause?.name ? ` cause=${cause.name}` : ""}`,
    );
    return { code: inner.code, message: inner.message, status: inner.status, stage };
  }
  if (inner instanceof AppError) {
    if (inner.status >= 500) console.error(`[${context}] app error code=${inner.code}`);
    return { code: inner.code, message: inner.message, status: inner.status, fields: inner.fields };
  }
  if (inner instanceof DatabaseError) {
    console.error(`[${context}] database error:`, inner.cause instanceof Error ? inner.cause.message : inner.message);
    return {
      code: "DB_ERROR",
      message: "The database is unavailable right now. Please try again shortly.",
      status: 503,
    };
  }
  if (inner instanceof ResumeParseError) {
    console.warn(`[${context}] resume parse error code=${inner.code}`);
    return { code: inner.code, message: inner.message, status: inner.status, stage };
  }

  console.error(
    `[${context}] unexpected error${stage ? ` stage=${stage}` : ""}:`,
    inner instanceof Error ? `${inner.name}: ${inner.message.slice(0, 300)}` : "unknown",
  );
  return {
    code: "INTERNAL",
    message:
      (stage && STAGE_FAILURE_MESSAGES[stage]) ??
      "Something went wrong while processing your request. Please try again.",
    status: 500,
    stage,
  };
}

export function jsonError(
  code: string,
  message: string,
  status: number,
  fields?: Record<string, string>,
): Response {
  const body: ApiErrorBody = { error: { code, message, ...(fields ? { fields } : {}) } };
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Wrap a route handler: any thrown error becomes a safe JSON error response. */
export function handle<Args extends unknown[]>(
  context: string,
  handler: (...args: Args) => Promise<Response> | Response,
) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      // Let Next's internal control-flow signals (dynamic bail-out during
      // prerender, redirect, notFound) propagate instead of logging them.
      unstable_rethrow(error);
      const e = toPublicError(error, context);
      return jsonError(e.code, e.message, e.status, e.fields);
    }
  };
}

/** Parse a JSON request body, rejecting malformed or oversized input. */
export async function readJson(request: Request, maxBytes = 256 * 1024): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > maxBytes) throw new AppError("PAYLOAD_TOO_LARGE", "The request is too large.", 413);
  try {
    return await request.json();
  } catch {
    throw new AppError("INVALID_REQUEST", "The request body must be valid JSON.", 400);
  }
}
