"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { Alert, Chip, Spinner, Toggle, buttonStyles } from "@/components/resume/ui";
import { JsonView } from "@/components/ui/JsonView";
import { Modal } from "@/components/ui/Modal";
import { errorMessage, request } from "@/lib/client/request";
import type { StepReadiness } from "@/types/processing";
import type { Prompt } from "@/types/prompt";
import { PromptForm } from "./PromptForm";

type Dialog =
  | { kind: "create"; stepId?: string }
  | { kind: "edit"; prompt: Prompt }
  | { kind: "view"; prompt: Prompt }
  | { kind: "delete"; prompt: Prompt }
  | null;

const FORMAT_LABEL = { json_schema: "JSON Schema", example: "Example JSON", none: "No schema" } as const;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export function PromptManager() {
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [steps, setSteps] = useState<StepReadiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await request<{ prompts: Prompt[]; steps: StepReadiness[] }>("/api/prompts");
      setPrompts(data.prompts);
      setSteps(data.steps);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Prompts could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial load from the API (an external system).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function toggle(prompt: Prompt, enabled: boolean) {
    setBusyId(prompt.id);
    setError(null);
    try {
      await request(`/api/prompts/${prompt.id}`, { method: "PATCH", body: { enabled } });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(prompt: Prompt) {
    setBusyId(prompt.id);
    try {
      await request(`/api/prompts/${prompt.id}`, { method: "DELETE" });
      setDialog(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  const closeDialog = useCallback(() => setDialog(null), []);

  return (
    <>
      <PageHeader
        title="Prompts"
        description="The AI instructions used by each processing step. Each step uses its one enabled prompt; changes apply to the next run."
        actions={
          <button type="button" className={buttonStyles.primary} onClick={() => setDialog({ kind: "create" })} disabled={loading || steps.length === 0}>
            New prompt
          </button>
        }
      />

      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-zinc-500"><Spinner /> Loading prompts…</div>
      ) : (
        <div className="space-y-5">
          {steps.map((step) => {
            const stepPrompts = prompts.filter((p) => p.stepId === step.id);
            return (
              <section key={step.id} className="rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <header className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                        Step {step.order}: {step.name}
                      </h2>
                      {step.ready ? <Chip tone="success">Ready</Chip> : <Chip tone="warning">Needs a prompt</Chip>}
                    </div>
                    <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">{step.description}</p>
                    {!step.ready && step.problem ? <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{step.problem}</p> : null}
                  </div>
                  <button type="button" className={buttonStyles.secondary} onClick={() => setDialog({ kind: "create", stepId: step.id })}>
                    Add prompt
                  </button>
                </header>

                {stepPrompts.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-zinc-500 dark:text-zinc-400">No prompts for this step yet.</p>
                ) : (
                  <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {stepPrompts.map((p) => (
                      <li key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-3.5">
                        <Toggle checked={p.enabled} onChange={(v) => toggle(p, v)} disabled={busyId === p.id} label={`${p.enabled ? "Disable" : "Enable"} ${p.name}`} />
                        <div className="min-w-0 flex-1">
                          <button type="button" onClick={() => setDialog({ kind: "view", prompt: p })} className="truncate text-left text-sm font-medium text-zinc-900 hover:text-indigo-600 dark:text-zinc-100 dark:hover:text-indigo-300">
                            {p.name}
                          </button>
                          <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                            v{p.version} · {FORMAT_LABEL[p.schemaFormat]} · updated {formatDate(p.updatedAt)}
                            {p.description ? ` · ${p.description}` : ""}
                          </p>
                        </div>
                        {p.enabled ? <Chip tone="accent">In use</Chip> : <Chip>Disabled</Chip>}
                        <div className="flex gap-1">
                          <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "view", prompt: p })}>View</button>
                          <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "edit", prompt: p })}>Edit</button>
                          <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "delete", prompt: p })}>Delete</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      <Modal open={dialog?.kind === "create" || dialog?.kind === "edit"} title={dialog?.kind === "edit" ? "Edit prompt" : "New prompt"} onClose={closeDialog} wide>
        {dialog?.kind === "create" || dialog?.kind === "edit" ? (
          <PromptForm
            steps={steps}
            prompts={prompts}
            initial={dialog.kind === "edit" ? dialog.prompt : undefined}
            defaultStepId={dialog.kind === "create" ? dialog.stepId : undefined}
            onCancel={closeDialog}
            onSaved={async () => {
              setDialog(null);
              await load();
            }}
          />
        ) : null}
      </Modal>

      <Modal
        open={dialog?.kind === "view"}
        title={dialog?.kind === "view" ? dialog.prompt.name : ""}
        onClose={closeDialog}
        wide
        footer={
          dialog?.kind === "view" ? (
            <button type="button" className={buttonStyles.primary} onClick={() => setDialog({ kind: "edit", prompt: dialog.prompt })}>
              Edit
            </button>
          ) : null
        }
      >
        {dialog?.kind === "view" ? <PromptDetails prompt={dialog.prompt} steps={steps} /> : null}
      </Modal>

      <Modal
        open={dialog?.kind === "delete"}
        title="Delete prompt?"
        onClose={closeDialog}
        footer={
          dialog?.kind === "delete" ? (
            <>
              <button type="button" className={buttonStyles.secondary} onClick={closeDialog}>Cancel</button>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-60"
                onClick={() => remove(dialog.prompt)}
                disabled={busyId === dialog.prompt.id}
              >
                {busyId === dialog.prompt.id ? <Spinner /> : null}
                Delete
              </button>
            </>
          ) : null
        }
      >
        {dialog?.kind === "delete" ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            “{dialog.prompt.name}” will be permanently deleted.
            {dialog.prompt.enabled ? " Its step will have no enabled prompt, so processing can’t start until you add or enable another one." : ""}{" "}
            Past processing runs keep their own copy of the prompt they used.
          </p>
        ) : null}
      </Modal>
    </>
  );
}

function PromptDetails({ prompt, steps }: { prompt: Prompt; steps: StepReadiness[] }) {
  const step = steps.find((s) => s.id === prompt.stepId);
  return (
    <div className="space-y-4 text-sm">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        <Detail label="Step" value={step ? `Step ${step.order}: ${step.name}` : prompt.stepId} />
        <Detail label="Status" value={prompt.enabled ? "Enabled" : "Disabled"} />
        <Detail label="Version" value={`v${prompt.version}`} />
        <Detail label="Output format" value={FORMAT_LABEL[prompt.schemaFormat]} />
        <Detail label="Created" value={formatDate(prompt.createdAt)} />
        <Detail label="Updated" value={formatDate(prompt.updatedAt)} />
      </dl>
      {prompt.description ? <p className="text-zinc-600 dark:text-zinc-300">{prompt.description}</p> : null}
      <div>
        <h3 className="mb-1.5 font-medium text-zinc-900 dark:text-zinc-100">Instructions</h3>
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs leading-5 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
          {prompt.content}
        </pre>
      </div>
      {prompt.schemaFormat !== "none" ? (
        <div>
          <h3 className="mb-1.5 font-medium text-zinc-900 dark:text-zinc-100">Expected output</h3>
          <JsonView value={prompt.outputSchema} />
        </div>
      ) : null}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</dt>
      <dd className="mt-0.5 font-medium text-zinc-900 dark:text-zinc-100">{value}</dd>
    </div>
  );
}
