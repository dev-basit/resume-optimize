"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { Alert, Card, FieldError, Spinner, buttonStyles, cx, inputStyles, labelStyles } from "@/components/resume/ui";
import { ClientApiError } from "@/lib/client/api";
import { errorMessage, request } from "@/lib/client/request";

interface StepModel {
  stepId: string;
  stepName: string;
  order: number;
  model: string;
}

export function ModelSettings() {
  const [steps, setSteps] = useState<StepModel[]>([]);
  const [models, setModels] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<string | null>(null);

  const apply = useCallback((next: StepModel[]) => {
    setSteps(next);
    setModels(Object.fromEntries(next.map((s) => [s.stepId, s.model])));
  }, []);

  const load = useCallback(async () => {
    setSuccess(null);
    setError(null);
    setFields({});
    try {
      const { steps } = await request<{ steps: StepModel[] }>("/api/admin/model-config");
      apply(steps);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorMessage(err, "Model settings could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setFields({});
    setSuccess(null);
    try {
      const { steps } = await request<{ steps: StepModel[] }>("/api/admin/model-config", {
        method: "PUT",
        body: { models },
      });
      apply(steps);
      setSuccess("Model settings saved. The next generation run will use these models.");
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "The settings could not be saved.");
      setFields(err instanceof ClientApiError ? (err.fields ?? {}) : {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Choose the LLM model used for each generation step. Changes take effect on the next run — no restart or redeploy needed."
      />

      {loadError ? (
        <div className="mb-4">
          <Alert>{loadError}</Alert>
        </div>
      ) : null}

      <Card
        title="Step models"
        description="Each of the four generation steps calls its own model. Enter any model name your provider supports (e.g. gpt-4.1, gpt-4.1-mini, gpt-4.1-nano)."
      >
        {loading ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading…</p>
        ) : (
          <form onSubmit={save} className="space-y-5">
            {steps.map((s) => (
              <div key={s.stepId}>
                <label htmlFor={`model-${s.stepId}`} className={labelStyles}>
                  Step {s.order}: {s.stepName}
                </label>
                <input
                  id={`model-${s.stepId}`}
                  className={inputStyles}
                  value={models[s.stepId] ?? ""}
                  onChange={(e) => setModels((m) => ({ ...m, [s.stepId]: e.target.value }))}
                  placeholder="e.g. gpt-4.1-mini"
                  disabled={saving}
                  aria-invalid={Boolean(fields[s.stepId])}
                  spellCheck={false}
                  autoComplete="off"
                />
                <FieldError message={fields[s.stepId]} />
              </div>
            ))}

            {steps.length === 0 ? <p className="text-sm text-zinc-500 dark:text-zinc-400">No generation steps are registered.</p> : null}

            {success ? <Alert tone="info">{success}</Alert> : null}
            {error ? <Alert>{error}</Alert> : null}

            <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <button type="button" className={buttonStyles.secondary} onClick={() => void load()} disabled={saving}>
                Reset
              </button>
              <button type="submit" className={cx(buttonStyles.primary)} disabled={saving || steps.length === 0}>
                {saving ? <Spinner /> : null}
                Save changes
              </button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
