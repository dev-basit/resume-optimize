"use client";

import { useState } from "react";
import { Spinner, cx } from "@/components/resume/ui";
import type { StepRun, StepStatus } from "@/types/processing";
import { StepResultViewer } from "./StepResultViewer";

const STATUS: Record<StepStatus, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" },
  running: { label: "Processing", cls: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200" },
  completed: { label: "Completed", cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200" },
  failed: { label: "Failed", cls: "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-200" },
  skipped: { label: "Not run", cls: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400" },
};

function duration(step: StepRun): string | null {
  if (!step.startedAt || !step.completedAt) return null;
  const ms = new Date(step.completedAt).getTime() - new Date(step.startedAt).getTime();
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function ProcessingStep({ step, isLast }: { step: StepRun; isLast: boolean }) {
  const hasResult = step.output != null || Boolean(step.rawResponse) || step.prompt != null;
  const [open, setOpen] = useState(step.status === "failed");
  const [showDetails, setShowDetails] = useState(false);
  const status = STATUS[step.status];
  const took = duration(step);

  return (
    <li className="relative pl-12">
      {!isLast ? <span className="absolute left-[1.06rem] top-10 bottom-0 w-px bg-zinc-200 dark:bg-zinc-800" aria-hidden /> : null}
      <span
        className={cx(
          "absolute left-0 top-1 flex size-9 items-center justify-center rounded-full border-2 text-sm font-semibold",
          step.status === "completed" && "border-emerald-500 bg-emerald-500 text-white",
          step.status === "failed" && "border-red-500 bg-red-500 text-white",
          step.status === "running" && "border-indigo-500 bg-white text-indigo-600 dark:bg-zinc-900",
          (step.status === "pending" || step.status === "skipped") && "border-zinc-300 bg-white text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900",
        )}
        aria-hidden
      >
        {step.status === "running" ? <Spinner className="size-4" /> : step.status === "completed" ? "✓" : step.status === "failed" ? "!" : step.order}
      </span>

      <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Step {step.order}</p>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">{step.stepName}</h3>
          </div>
          <div className="flex items-center gap-2">
            {took ? <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{took}</span> : null}
            <span className={cx("rounded-full px-2.5 py-0.5 text-xs font-medium", status.cls)} aria-live="polite">
              {status.label}
            </span>
          </div>
        </div>

        {step.status === "running" ? (
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">Waiting for the AI response…</p>
        ) : null}
        {step.status === "skipped" ? (
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">Not run because an earlier step failed.</p>
        ) : null}

        {step.error ? (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200" role="alert">
            {step.error.message}
            {step.error.details ? (
              <>
                <button type="button" onClick={() => setShowDetails((v) => !v)} className="ml-1 font-semibold underline">
                  {showDetails ? "Hide details" : "Show validation details"}
                </button>
                {showDetails ? <pre className="mt-2 whitespace-pre-wrap font-mono text-xs">{step.error.details}</pre> : null}
              </>
            ) : null}
          </div>
        ) : null}

        {hasResult ? (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="text-sm font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
            >
              {open ? "Hide result" : step.status === "completed" ? "View result" : "Inspect"}
            </button>
            {open ? <div className="mt-3"><StepResultViewer step={step} /></div> : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
