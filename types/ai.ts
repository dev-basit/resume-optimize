import type { z } from "zod";

export type AIErrorCode =
  | "CONFIG"
  | "AUTH"
  | "RATE_LIMIT"
  | "QUOTA_EXCEEDED"
  | "TIMEOUT"
  | "PROVIDER"
  | "INVALID_RESPONSE"
  | "ABORTED";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface GenerateJSONParams<T extends z.ZodType> {
  /** Short identifier for the schema; used for structured outputs and logs. */
  name: string;
  /** The model to use for this call (resolved per step from the saved settings). */
  model: string;
  system: string;
  user: string;
  schema: T;
  /**
   * JSON Schema to send to the model. Defaults to one derived from `schema`;
   * pass the user's own schema to send it verbatim.
   */
  jsonSchema?: Record<string, unknown>;
  /**
   * Stable key that lets the provider route repeated calls with the same static
   * prefix to the same prompt cache (reduces input cost). Typically the step id.
   */
  cacheKey?: string;
  signal?: AbortSignal;
}

export interface StructuredResult<T> {
  /** Validated, parsed output. */
  data: T;
  /** Exact text the model returned (for audit/debugging). */
  raw: string;
}

export interface GenerateTextParams {
  /** The model to use for this call. */
  model: string;
  system: string;
  user: string;
  signal?: AbortSignal;
}

/**
 * Provider-agnostic contract. Business logic depends only on this interface,
 * so adding Anthropic, Gemini, etc. means adding one class + a factory entry.
 */
export interface AIProvider {
  readonly id: string;
  generateJSON<T extends z.ZodType>(params: GenerateJSONParams<T>): Promise<z.infer<T>>;
  /** Like generateJSON, but also returns the raw model text. */
  generateStructured<T extends z.ZodType>(params: GenerateJSONParams<T>): Promise<StructuredResult<z.infer<T>>>;
  generateText(params: GenerateTextParams): Promise<string>;
}
