import { z } from "zod";
import type { SchemaFormat } from "@/types/prompt";

/**
 * Prompt output schemas are user-supplied. Two formats are supported:
 * - "json_schema": a JSON Schema document; responses are validated against it.
 * - "example":     an example of the expected JSON; its structure (keys and
 *                  value types) is inferred and enforced.
 * - "none":        any JSON object is accepted.
 */

const JSON_TYPES = new Set(["object", "array", "string", "number", "integer", "boolean", "null"]);

export class OutputSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OutputSchemaError";
  }
}

/** Best guess of the format of pasted schema text (used to preselect the editor option). */
export function detectSchemaFormat(text: string): SchemaFormat {
  if (!text.trim()) return "none";
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return "example"; // invalid JSON is reported by validation
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const v = value as Record<string, unknown>;
    if (typeof v.$schema === "string") return "json_schema";
    const typeIsJsonType =
      (typeof v.type === "string" && JSON_TYPES.has(v.type)) ||
      (Array.isArray(v.type) && v.type.every((t) => typeof t === "string" && JSON_TYPES.has(t)));
    if (typeIsJsonType && ("properties" in v || "items" in v || "required" in v || v.type !== "object")) {
      return "json_schema";
    }
    if (["anyOf", "oneOf", "allOf"].some((k) => Array.isArray(v[k]))) return "json_schema";
  }
  return "example";
}

/** Infer a JSON Schema from an example value. All example keys are required. */
export function inferSchemaFromExample(value: unknown): Record<string, unknown> {
  if (value === null) return {};
  if (Array.isArray(value)) {
    return { type: "array", items: value.length ? inferSchemaFromExample(value[0]) : {} };
  }
  switch (typeof value) {
    case "string":
      return { type: "string" };
    case "number":
      return { type: "number" };
    case "boolean":
      return { type: "boolean" };
    case "object": {
      const entries = Object.entries(value as Record<string, unknown>);
      return {
        type: "object",
        properties: Object.fromEntries(entries.map(([k, v]) => [k, inferSchemaFromExample(v)])),
        required: entries.map(([k]) => k),
      };
    }
    default:
      return {};
  }
}

export interface CompiledOutputSchema {
  /** JSON Schema sent to the model (structured outputs / instructions). */
  jsonSchema: Record<string, unknown>;
  /** Validator for the model's response. */
  validator: z.ZodType;
}

const ANY_OBJECT_SCHEMA = { type: "object" } as const;

/**
 * Parse and compile a prompt's output schema. Throws OutputSchemaError with a
 * user-readable message when the schema text is invalid.
 */
export function compileOutputSchema(text: string, format: SchemaFormat): CompiledOutputSchema {
  if (format === "none" || !text.trim()) {
    return { jsonSchema: { ...ANY_OBJECT_SCHEMA }, validator: z.record(z.string(), z.unknown()) };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new OutputSchemaError(
      `The expected output is not valid JSON: ${error instanceof Error ? error.message : "parse error"}.`,
    );
  }

  let jsonSchema: Record<string, unknown>;
  if (format === "example") {
    if (parsed === null || typeof parsed !== "object") {
      throw new OutputSchemaError("The example output must be a JSON object or array.");
    }
    jsonSchema = inferSchemaFromExample(parsed);
  } else {
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new OutputSchemaError("A JSON Schema must be a JSON object.");
    }
    jsonSchema = parsed as Record<string, unknown>;
  }

  try {
    const validator = z.fromJSONSchema(jsonSchema as Parameters<typeof z.fromJSONSchema>[0]);
    return { jsonSchema, validator };
  } catch (error) {
    throw new OutputSchemaError(
      `The JSON Schema could not be used for validation: ${error instanceof Error ? error.message : "unsupported schema"}.`,
    );
  }
}
