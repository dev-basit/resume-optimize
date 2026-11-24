"use client";

import { useState } from "react";
import { cx } from "@/components/resume/ui";
import { JsonView } from "@/components/ui/JsonView";
import type { StepRun } from "@/types/processing";

type Tab = "output" | "raw" | "input" | "prompt";

/** Inspect a step's validated output, raw AI response, input snapshot, and the prompt version used. */
export function StepResultViewer({ step }: { step: StepRun }) {
  const tabs: { id: Tab; label: string; available: boolean }[] = [
    { id: "output", label: "Output", available: step.output !== null && step.output !== undefined },
    { id: "raw", label: "Raw AI response", available: Boolean(step.rawResponse) },
    { id: "input", label: "Input", available: step.input !== null && step.input !== undefined },
    { id: "prompt", label: "Prompt used", available: Boolean(step.prompt) },
  ];
  const available = tabs.filter((t) => t.available);
  const [tab, setTab] = useState<Tab>(available[0]?.id ?? "output");
  if (available.length === 0) return null;
  const current = available.some((t) => t.id === tab) ? tab : available[0].id;

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-1" role="tablist">
        {available.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={current === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              "rounded-lg px-2.5 py-1 text-xs font-medium transition",
              current === t.id
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {current === "output" ? <JsonView value={step.output} /> : null}
        {current === "raw" ? <JsonView value={step.rawResponse ?? ""} /> : null}
        {current === "input" ? <JsonView value={step.input} /> : null}
        {current === "prompt" && step.prompt ? (
          <div className="space-y-2">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              “{step.prompt.name}”, version {step.prompt.version}. This is the exact copy used for this run, even if the prompt has changed since.
            </p>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs leading-5 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {step.prompt.content}
            </pre>
            {step.prompt.schemaFormat !== "none" ? <JsonView value={step.prompt.outputSchema} maxHeightClass="max-h-56" /> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
