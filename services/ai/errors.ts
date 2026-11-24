import type { AIErrorCode } from "@/types/ai";

/** Error with a user-safe message. Never include keys or document content here. */
export class AIError extends Error {
  readonly code: AIErrorCode;
  readonly status: number;
  /** Last raw model output, when the failure happened after a response (e.g. invalid JSON). */
  readonly rawResponse?: string;
  /** Validation details for invalid responses (safe to log; no secrets). */
  readonly details?: string;

  constructor(
    code: AIErrorCode,
    message: string,
    options?: { cause?: unknown; rawResponse?: string; details?: string },
  ) {
    super(message, options);
    this.name = "AIError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.rawResponse = options?.rawResponse;
    this.details = options?.details;
  }
}

const STATUS_BY_CODE: Record<AIErrorCode, number> = {
  CONFIG: 500,
  AUTH: 502,
  RATE_LIMIT: 429,
  QUOTA_EXCEEDED: 402,
  TIMEOUT: 504,
  PROVIDER: 502,
  INVALID_RESPONSE: 502,
  ABORTED: 499,
};
