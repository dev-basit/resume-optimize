"use client";

import { Alert, Spinner, buttonStyles } from "@/components/resume/ui";
import type { ProcessingRun } from "@/types/processing";
import { DocumentHeaderButtons, useGeneratedDocuments } from "./GeneratedDocuments";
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
          {run.status === "failed" ? (
            <button type="button" className={buttonStyles.secondary} onClick={onRetry} disabled={retrying}>
              {retrying ? <Spinner /> : null}
              Retry failed step
            </button>
          ) : null}
        </div>
      </div>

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

      {/* The generated resume / cover letter PDFs are downloadable from the
          header buttons (DocumentHeaderButtons); the inline panel is hidden. */}

      {showResults ? <JobResultsPanel run={run} /> : null}
    </section>
  );
}
