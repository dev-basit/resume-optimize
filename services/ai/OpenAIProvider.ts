import "server-only";
import OpenAI, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
  AuthenticationError,
  BadRequestError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
} from "openai";
import type { ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";
import { z } from "zod";
import type { ProviderConfig, StructuredOutputMode } from "@/lib/env";
import type {
  AIProvider,
  ChatMessage,
  GenerateJSONParams,
  GenerateTextParams,
  StructuredResult,
} from "@/types/ai";
import { AIError } from "./errors";
import { extractJSON } from "./json";

const MODE_FALLBACK: Record<StructuredOutputMode, StructuredOutputMode | null> = {
  json_schema: "json_object",
  json_object: "prompt",
  prompt: null,
};

/**
 * Remembers when an endpoint rejected a structured-output mode so later calls
 * skip straight to a supported mode. Keyed per model + base URL.
 */
const downgradedModes = new Map<string, StructuredOutputMode>();

/** Models that rejected `reasoning_effort` (e.g. non-reasoning models); we stop sending it for them. */
const reasoningUnsupported = new Set<string>();

/** True when a 400 is specifically about the `reasoning_effort` parameter. */
function isReasoningParamError(error: unknown): boolean {
  if (!(error instanceof BadRequestError)) return false;
  const param = (error as { param?: string | null }).param;
  return param === "reasoning_effort" || /reasoning_effort/i.test(error.message ?? "");
}

/**
 * OpenAI Chat Completions provider (api.openai.com, or an Azure/proxy endpoint
 * via OPENAI_BASE_URL).
 */
export class OpenAIProvider implements AIProvider {
  readonly id = "openai";
  protected readonly client: OpenAI;
  protected readonly config: ProviderConfig;

  constructor(config: ProviderConfig) {
    this.config = config;
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      timeout: config.timeoutMs,
      maxRetries: config.maxRetries,
    });
  }

  // Structured-output downgrades are remembered per model + endpoint.
  private modeKey(model: string) {
    return `${model}|${this.config.baseURL ?? ""}`;
  }

  async generateText({ system, user, model, signal }: GenerateTextParams): Promise<string> {
    const content = await this.complete(
      [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      undefined,
      model,
      signal,
    );
    return content.trim();
  }

  async generateJSON<T extends z.ZodType>(params: GenerateJSONParams<T>): Promise<z.infer<T>> {
    return (await this.generateStructured(params)).data;
  }

  async generateStructured<T extends z.ZodType>(
    params: GenerateJSONParams<T>,
  ): Promise<StructuredResult<z.infer<T>>> {
    const { name, schema, signal, model } = params;
    const jsonSchema = params.jsonSchema ?? toProviderSchema(schema);
    const modeKey = this.modeKey(model);
    let mode = downgradedModes.get(modeKey) ?? this.config.structuredOutput;

    for (;;) {
      try {
        return await this.generateJSONWithMode(params, jsonSchema, mode);
      } catch (error) {
        // Some endpoints reject response_format variants with a 400. Step down
        // to a less demanding mode instead of failing the whole workflow.
        const next = MODE_FALLBACK[mode];
        if (error instanceof BadRequestError && next && !signal?.aborted) {
          console.warn(
            `[ai:openai] "${mode}" structured output rejected for ${name}; falling back to "${next}".`,
          );
          mode = next;
          downgradedModes.set(modeKey, mode);
          continue;
        }
        throw this.normalizeError(error, model);
      }
    }
  }

  private async generateJSONWithMode<T extends z.ZodType>(
    { name, system, user, schema, signal, model, cacheKey }: GenerateJSONParams<T>,
    jsonSchema: Record<string, unknown>,
    mode: StructuredOutputMode,
  ): Promise<StructuredResult<z.infer<T>>> {
    const schemaInstruction =
      mode === "json_schema"
        ? "Respond only with JSON that conforms to the provided schema."
        : `Respond only with a single JSON object (no markdown, no commentary) that conforms to this JSON Schema:\n${JSON.stringify(jsonSchema)}`;

    const messages: ChatMessage[] = [
      { role: "system", content: `${system}\n\n${schemaInstruction}` },
      { role: "user", content: user },
    ];

    const responseFormat: ChatCompletionCreateParamsNonStreaming["response_format"] =
      mode === "json_schema"
        ? {
            type: "json_schema",
            json_schema: { name: sanitizeSchemaName(name), schema: jsonSchema, strict: false },
          }
        : mode === "json_object"
          ? { type: "json_object" }
          : undefined;

    // One repair round-trip: show the model its output and the validation errors.
    let lastRaw = "";
    let lastIssues = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const raw = await this.complete(messages, responseFormat, model, signal, cacheKey);
      lastRaw = raw;
      let issues: string;
      try {
        const parsed = schema.safeParse(extractJSON(raw));
        if (parsed.success) return { data: parsed.data, raw };
        issues = z.prettifyError(parsed.error);
      } catch (error) {
        issues = error instanceof Error ? error.message : "Output was not valid JSON.";
      }

      lastIssues = issues;
      console.warn(`[ai:${this.id}] ${name} response failed validation (attempt ${attempt + 1}).`);
      messages.push(
        { role: "assistant", content: raw },
        {
          role: "user",
          content: `Your previous response was invalid:\n${issues.slice(0, 2000)}\n\nReturn the corrected, complete JSON object only.`,
        },
      );
    }

    throw new AIError(
      "INVALID_RESPONSE",
      "The AI model returned a response in an unexpected format. Please try again or use a more capable model.",
      { rawResponse: lastRaw, details: lastIssues.slice(0, 2000) },
    );
  }

  private async complete(
    messages: ChatMessage[],
    responseFormat: ChatCompletionCreateParamsNonStreaming["response_format"],
    model: string,
    signal?: AbortSignal,
    cacheKey?: string,
  ): Promise<string> {
    const effort = this.config.reasoningEffort;
    const sendReasoning = Boolean(effort) && !reasoningUnsupported.has(model);
    const body: ChatCompletionCreateParamsNonStreaming = {
      model,
      messages,
      ...(responseFormat ? { response_format: responseFormat } : {}),
      ...(this.config.temperature !== undefined ? { temperature: this.config.temperature } : {}),
      // Rank 3 (prompt caching): a stable key routes repeated calls that share
      // the same static prefix to the same cache, discounting input tokens.
      ...(cacheKey ? { prompt_cache_key: cacheKey } : {}),
      // Reasoning models (gpt-5 / o-series): a lower effort trades a little depth
      // for a much faster response. Non-reasoning models reject it, so it is
      // dropped per-model the first time it is refused (see createCompletion).
      ...(sendReasoning ? { reasoning_effort: effort } : {}),
    };

    const completion = await this.createCompletion(body, model, signal);
    const choice = completion.choices?.[0];
    if (!choice) {
      throw new AIError("INVALID_RESPONSE", "The AI provider returned an empty response.");
    }
    if (choice.finish_reason === "length") {
      throw new AIError(
        "INVALID_RESPONSE",
        "The AI response was cut off because it exceeded the model's output limit. Try a model with a larger output window.",
      );
    }
    if (choice.finish_reason === "content_filter" || choice.message?.refusal) {
      throw new AIError("INVALID_RESPONSE", "The AI provider declined to generate this content.");
    }
    const content = choice.message?.content;
    if (!content || !content.trim()) {
      throw new AIError("INVALID_RESPONSE", "The AI provider returned an empty response.");
    }
    return content;
  }

  /**
   * Create a chat completion, dropping `reasoning_effort` and retrying once if
   * the model does not support that parameter (remembered for later calls).
   */
  private async createCompletion(
    body: ChatCompletionCreateParamsNonStreaming,
    model: string,
    signal?: AbortSignal,
  ) {
    try {
      return await this.client.chat.completions.create(body, { signal });
    } catch (error) {
      if (body.reasoning_effort && isReasoningParamError(error)) {
        reasoningUnsupported.add(model);
        const retry = { ...body };
        delete retry.reasoning_effort;
        return await this.client.chat.completions.create(retry, { signal });
      }
      throw error;
    }
  }

  /** Map SDK/network errors to user-safe AIErrors. Never echoes request content or keys. */
  protected normalizeError(error: unknown, model = ""): AIError {
    if (error instanceof AIError) return error;
    const label = "OpenAI";

    if (error instanceof APIUserAbortError) {
      return new AIError("ABORTED", "The request was cancelled.", { cause: error });
    }
    if (error instanceof APIConnectionTimeoutError) {
      return new AIError(
        "TIMEOUT",
        `${label} did not respond in time. Try again, or increase AI_TIMEOUT_MS.`,
        { cause: error },
      );
    }
    if (error instanceof APIConnectionError) {
      return new AIError(
        "PROVIDER",
        `Could not connect to ${label}. Check the base URL and your network connection.`,
        { cause: error },
      );
    }
    if (error instanceof AuthenticationError || error instanceof PermissionDeniedError) {
      return new AIError(
        "AUTH",
        `${label} rejected the API key. Check the configured API key and its permissions.`,
        { cause: error },
      );
    }
    if (error instanceof RateLimitError) {
      // OpenAI uses 429 for two different problems; the error type tells them apart.
      if (error.type === "insufficient_quota" || error.code === "insufficient_quota" || error.code === "credit_balance_exhausted") {
        return new AIError(
          "QUOTA_EXCEEDED",
          `${label} reports no remaining credits or quota for the organization/project that owns this API key. Add credits in the OpenAI billing settings for that organization, raise its usage limit, or use an API key from an organization that has credits.`,
          { cause: error },
        );
      }
      return new AIError(
        "RATE_LIMIT",
        `${label} rate limit reached for model "${model}" (too many requests or tokens per minute). Wait a moment and try again.`,
        { cause: error },
      );
    }
    if (error instanceof NotFoundError) {
      return new AIError(
        "CONFIG",
        `${label} could not find model "${model}". Check the model name configured in Settings and the base URL.`,
        { cause: error },
      );
    }
    if (error instanceof BadRequestError) {
      return new AIError(
        "PROVIDER",
        `${label} rejected the request (400). The model may not support this request or the input may be too long.`,
        { cause: error },
      );
    }
    if (error instanceof APIError) {
      return new AIError(
        "PROVIDER",
        `${label} returned an error${error.status ? ` (${error.status})` : ""}. Please try again shortly.`,
        { cause: error },
      );
    }
    if (error instanceof Error && error.name === "AbortError") {
      return new AIError("ABORTED", "The request was cancelled.", { cause: error });
    }
    return new AIError("PROVIDER", `Unexpected error while contacting ${label}.`, {
      cause: error,
    });
  }
}

function toProviderSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

function sanitizeSchemaName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
}
