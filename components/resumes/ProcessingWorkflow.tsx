"use client";

import { useState } from "react";
import { Alert, Spinner, buttonStyles } from "@/components/resume/ui";
import type { ProcessingRun } from "@/types/processing";
import { DocumentHeaderButtons, GeneratedDocumentsPanel, useGeneratedDocuments } from "./GeneratedDocuments";
import { JobResultsPanel } from "./JobResultsPanel";
import { ProcessingStep } from "./ProcessingStep";

const RUN_STATUS = {
  pending: "Queued",
  running: "Processing",
  completed: "Completed",
  failed: "Failed",
} as const;

/** The step timeline for one processing run. */
export function ProcessingWorkflow({
  run,
  onRetry,
  retrying,
  showResults = true,
}: {
  run: ProcessingRun;
  onRetry: () => void;
  retrying: boolean;
  /** Render the Job results panel inline (false when the page shows it in its own column). */
  showResults?: boolean;
}) {
  const [showJd, setShowJd] = useState(false);
  const completed = run.steps.filter((s) => s.status === "completed").length;
  const generated = useGeneratedDocuments(run);

  return (
    <section aria-label="Processing workflow" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
            {run.jobTitle ? `${run.jobTitle} · ` : ""}
            {RUN_STATUS[run.status]}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Started {new Date(run.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} ·{" "}
            {completed} of {run.steps.length} steps completed · ID {run.id.slice(0, 8)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Download buttons for the generated PDFs, in the second-column header. */}
          <DocumentHeaderButtons state={generated} />
          <button type="button" className={buttonStyles.ghost} onClick={() => setShowJd((v) => !v)} aria-expanded={showJd}>
            {showJd ? "Hide job information" : "Submitted job information"}
          </button>
          {run.status === "failed" ? (
            <button type="button" className={buttonStyles.secondary} onClick={onRetry} disabled={retrying}>
              {retrying ? <Spinner /> : null}
              Retry failed step
            </button>
          ) : null}
        </div>
      </div>

      {showJd ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-3 text-xs leading-5 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          <p>
            <span className="font-semibold">Job title:</span> {run.jobTitle || "—"}
          </p>
          <p className="mt-2 font-semibold">Job description:</p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-sans">{run.jobDescription}</pre>
        </div>
      ) : null}

      {run.status === "failed" && run.error ? (
        <Alert title="Processing stopped">
          {run.error.message}
          {completed > 0 ? <p className="mt-1 opacity-80">Results from completed steps are kept. Retry continues from the failed step.</p> : null}
        </Alert>
      ) : null}

      <ol className="space-y-4">
        {run.steps.map((step, i) => (
          <ProcessingStep key={`${step.id}-${step.status}`} step={step} isLast={i === run.steps.length - 1} />
        ))}
      </ol>

      {/* Generated resume / cover letter PDFs (Part B) after the steps. */}
      <GeneratedDocumentsPanel state={generated} />

      {showResults ? <JobResultsPanel run={run} /> : null}

      {run.status === "completed" ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          All configured steps completed. Further processing steps will appear here as they are added.
        </p>
      ) : null}
    </section>
  );
}
