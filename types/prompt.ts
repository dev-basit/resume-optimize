/** How a prompt's expected output is described. */
export type SchemaFormat = "json_schema" | "example" | "none";

export interface Prompt {
  id: string;
  name: string;
  description: string;
  /** Processing step this prompt drives (see the step registry). */
  stepId: string;
  /** The AI instructions. May reference step variables as {{variable_name}}. */
  content: string;
  /** JSON Schema or example JSON text; empty when schemaFormat is "none". */
  outputSchema: string;
  schemaFormat: SchemaFormat;
  enabled: boolean;
  /** Increments whenever content, schema, or step changes. */
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PromptInput {
  name: string;
  description: string;
  stepId: string;
  content: string;
  outputSchema: string;
  schemaFormat: SchemaFormat;
  enabled: boolean;
}

/** Immutable copy of the prompt used by a step run (for audit/debugging). */
export interface PromptSnapshot {
  id: string;
  name: string;
  version: number;
  content: string;
  outputSchema: string;
  schemaFormat: SchemaFormat;
}
