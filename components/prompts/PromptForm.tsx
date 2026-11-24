"use client";

import { useRef, useState } from "react";
import { ClientApiError } from "@/lib/client/api";
import { request } from "@/lib/client/request";
import { detectSchemaFormat } from "@/lib/outputSchema";
import type { StepInfo } from "@/types/processing";
import type { Prompt, PromptInput, SchemaFormat } from "@/types/prompt";
import { Alert, FieldError, Spinner, Toggle, buttonStyles, cx, inputStyles, labelStyles, textareaStyles } from "@/components/resume/ui";
import { JsonView } from "@/components/ui/JsonView";

const FORMAT_OPTIONS: { value: SchemaFormat; label: string; hint: string }[] = [
  { value: "json_schema", label: "JSON Schema", hint: "Responses are validated against this JSON Schema." },
  { value: "example", label: "Example JSON", hint: "The structure (keys and value types) of this example is enforced." },
  { value: "none", label: "No schema", hint: "Any JSON object is accepted." },
];

function jsonProblem(text: string): string | null {
  if (!text.trim()) return null;
  try {
    JSON.parse(text);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Invalid JSON";
  }
}

export function PromptForm({
  steps,
  prompts = [],
  initial,
  defaultStepId,
  onSaved,
  onCancel,
}: {
  steps: StepInfo[];
  /** All prompts; used to show what earlier-step variables will contain. */
  prompts?: Prompt[];
  initial?: Prompt;
  defaultStepId?: string;
  onSaved: (prompt: Prompt) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<PromptInput>(() => ({
    name: initial?.name ?? "",
    description: initial?.description ?? "",
    stepId: initial?.stepId ?? defaultStepId ?? steps[0]?.id ?? "",
    content: initial?.content ?? "",
    outputSchema: initial?.outputSchema ?? "",
    schemaFormat: initial?.schemaFormat ?? "json_schema",
    enabled: initial?.enabled ?? true,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const contentRef = useRef<HTMLTextAreaElement>(null);

  const step = steps.find((s) => s.id === form.stepId);
  const schemaJsonProblem = form.schemaFormat === "none" ? null : jsonProblem(form.outputSchema);
  const set = <K extends keyof PromptInput>(key: K, value: PromptInput[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setFields((f) => ({ ...f, [key]: "" }));
  };

  function insertVariable(name: string) {
    const el = contentRef.current;
    const token = `{{${name}}}`;
    if (!el) return set("content", form.content + token);
    const start = el.selectionStart ?? form.content.length;
    const end = el.selectionEnd ?? start;
    const next = form.content.slice(0, start) + token + form.content.slice(end);
    set("content", next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const body = { ...form, outputSchema: form.schemaFormat === "none" ? "" : form.outputSchema };
      const result = initial
        ? await request<{ prompt: Prompt }>(`/api/prompts/${initial.id}`, { method: "PUT", body })
        : await request<{ prompt: Prompt }>("/api/prompts", { method: "POST", body });
      onSaved(result.prompt);
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(err.message);
        setFields(err.fields ?? {});
      } else {
        setError("The prompt could not be saved. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelStyles} htmlFor="prompt-name">Name</label>
          <input id="prompt-name" className={inputStyles} value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={120} required />
          <FieldError message={fields.name} />
        </div>
        <div>
          <label className={labelStyles} htmlFor="prompt-step">Processing step</label>
          <select id="prompt-step" className={inputStyles} value={form.stepId} onChange={(e) => set("stepId", e.target.value)}>
            {steps.map((s) => (
              <option key={s.id} value={s.id}>
                Step {s.order}: {s.name}
              </option>
            ))}
          </select>
          <FieldError message={fields.stepId} />
        </div>
      </div>

      <div>
        <label className={labelStyles} htmlFor="prompt-description">Description <span className="font-normal text-zinc-400">(optional)</span></label>
        <input id="prompt-description" className={inputStyles} value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={1000} />
        <FieldError message={fields.description} />
      </div>

      <div>
        <label className={labelStyles} htmlFor="prompt-content">Prompt instructions</label>
        {step?.variables.length ? (
          <div className="mb-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
            <p className="mb-1.5">
              Variables for this step. Insert one to place it in the instructions; any variable you don&apos;t use is
              sent to the model after your instructions automatically.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {step.variables.map((v) => (
                <button
                  key={v.name}
                  type="button"
                  title={v.description}
                  onClick={() => insertVariable(v.name)}
                  className="rounded-md border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[11px] text-indigo-700 hover:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-indigo-300"
                >
                  {`{{${v.name}}}`}
                </button>
              ))}
            </div>
            {step.variables
              .filter((v) => v.sourceStepId)
              .map((v) => {
                const source = steps.find((s) => s.id === v.sourceStepId);
                const sourcePrompt = prompts.find((p) => p.stepId === v.sourceStepId && p.enabled);
                return (
                  <details key={v.name} className="mt-2">
                    <summary className="cursor-pointer select-none font-medium text-zinc-700 dark:text-zinc-300">
                      What <span className="font-mono">{`{{${v.name}}}`}</span> contains
                    </summary>
                    {sourcePrompt && sourcePrompt.schemaFormat !== "none" ? (
                      <div className="mt-1.5">
                        <p className="mb-1.5">
                          The validated output of Step {source?.order}, shaped by the expected output of “{sourcePrompt.name}”
                          {sourcePrompt.schemaFormat === "example" ? " (example below)" : " (JSON Schema below)"}:
                        </p>
                        <JsonView value={sourcePrompt.outputSchema} maxHeightClass="max-h-48" />
                      </div>
                    ) : (
                      <p className="mt-1.5">
                        The validated JSON output of Step {source?.order}. Its shape is defined by the expected output of that
                        step’s enabled prompt{sourcePrompt ? "" : ", which isn’t configured yet"}.
                      </p>
                    )}
                  </details>
                );
              })}
          </div>
        ) : null}
        <textarea
          id="prompt-content"
          ref={contentRef}
          className={cx(textareaStyles, "h-64 font-mono text-xs leading-5")}
          value={form.content}
          onChange={(e) => set("content", e.target.value)}
          placeholder="The AI instructions for this step…"
          required
        />
        <FieldError message={fields.content} />
      </div>

      <div>
        <span className={labelStyles}>Expected JSON output</span>
        <div className="mb-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Expected output format">
          {FORMAT_OPTIONS.map((o) => (
            <label
              key={o.value}
              className={cx(
                "cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition",
                form.schemaFormat === o.value
                  ? "border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200"
                  : "border-zinc-300 text-zinc-600 hover:border-zinc-400 dark:border-zinc-700 dark:text-zinc-300",
              )}
            >
              <input type="radio" name="schemaFormat" className="sr-only" checked={form.schemaFormat === o.value} onChange={() => set("schemaFormat", o.value)} />
              {o.label}
            </label>
          ))}
        </div>
        <p className="mb-2 text-xs text-zinc-500 dark:text-zinc-400">{FORMAT_OPTIONS.find((o) => o.value === form.schemaFormat)?.hint}</p>
        {step?.outputContract ? (
          <details className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
            <summary className="cursor-pointer select-none font-medium">
              This step also requires these output fields (always enforced)
            </summary>
            <p className="mt-1.5 mb-2">
              The application reads and saves these fields, so every response must include them in addition to anything
              your expected output defines. Extra fields are kept.
            </p>
            <JsonView value={step.outputContract} maxHeightClass="max-h-56" />
          </details>
        ) : null}
        {form.schemaFormat !== "none" ? (
          <>
            <textarea
              className={cx(textareaStyles, "h-48 font-mono text-xs leading-5")}
              value={form.outputSchema}
              onChange={(e) => set("outputSchema", e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData("text");
                if (!form.outputSchema.trim() && pasted.trim()) {
                  const detected = detectSchemaFormat(pasted);
                  if (detected !== "none") setForm((f) => ({ ...f, schemaFormat: detected }));
                }
              }}
              placeholder={form.schemaFormat === "json_schema" ? '{ "type": "object", "properties": { … } }' : '{ "field": "example value" }'}
              aria-label="Expected JSON output"
            />
            {schemaJsonProblem ? <FieldError message={`Not valid JSON yet: ${schemaJsonProblem}`} /> : <FieldError message={fields.outputSchema} />}
          </>
        ) : null}
      </div>

      <label className="flex items-center gap-3 text-sm text-zinc-800 dark:text-zinc-200">
        <Toggle checked={form.enabled} onChange={(v) => set("enabled", v)} label="Enabled" />
        Enabled <span className="text-xs text-zinc-500">(one enabled prompt per step)</span>
      </label>
      <FieldError message={fields.enabled} />

      {error ? <Alert>{error}</Alert> : null}

      <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <button type="button" className={buttonStyles.secondary} onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className={buttonStyles.primary} disabled={saving || Boolean(schemaJsonProblem)}>
          {saving ? <Spinner /> : null}
          {initial ? "Save changes" : "Create prompt"}
        </button>
      </div>
    </form>
  );
}
