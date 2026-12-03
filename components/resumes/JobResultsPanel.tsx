import { Chip } from "@/components/resume/ui";
import type { ProcessingRun } from "@/types/processing";

const STACK_STEP_ID = "stack_classification";

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Whether a run has any saved results to show (a results step completed). */
export function hasJobResults(run: ProcessingRun): boolean {
  return run.steps.some((s) => (s.stepId === "tools_extraction" || s.stepId === STACK_STEP_ID) && s.status === "completed");
}

/** Saved results for a job: extracted technologies and job classification facts. */
export function JobResultsPanel({ run }: { run: ProcessingRun }) {
  const { tools, experienceYears } = run.results;
  const toolsStep = run.steps.find((s) => s.stepId === "tools_extraction");
  const stackStep = run.steps.find((s) => s.stepId === STACK_STEP_ID);
  const classification = (stackStep?.status === "completed" ? stackStep.output : null) as Record<string, unknown> | null;

  if (toolsStep?.status !== "completed" && stackStep?.status !== "completed") return null;

  return (
    <section aria-label="Job results" className="@container rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Job results</h3>

      {toolsStep?.status === "completed" ? (
        <div className="mt-4">
          <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            Required technologies ({tools.length})
          </h4>
          {tools.length ? (
            <div className="flex flex-wrap gap-1.5">
              {tools.map((t) => (
                <Chip key={t.name} tone="accent">
                  {t.name}
                  <span className="ml-1 tabular-nums opacity-60">{t.score}</span>
                </Chip>
              ))}
            </div>
          ) : (
            <p className="text-sm text-zinc-500">No technologies met the extraction criteria.</p>
          )}
        </div>
      ) : null}

      {stackStep?.status === "completed" ? (
        <div className="mt-5 space-y-4">
          {/* One horizontal row; items wrap (never overflow) when the column is narrow. */}
          <dl className="flex flex-wrap gap-2 @sm:flex-nowrap">
            <Fact label="Engineering domain" value={readString(classification?.engineering_domain) || "—"} size="flex-[1_1_7rem] @sm:flex-[1_1_0]" />
            <Fact label="Role specialization" value={readString(classification?.role_specialization) || "—"} size="flex-[1_1_9rem] @sm:flex-[1.6_1_0]" />
            <Fact
              label="Experience years"
              // 0 is the saved fallback when the job doesn't state a requirement.
              value={String(experienceYears)}
              note={experienceYears === 0 ? "(experience not mentioned)" : undefined}
              size="flex-[0_1_auto] max-w-[9.5rem]"
            />
          </dl>
        </div>
      ) : null}
    </section>
  );
}

function Fact({ label, value, note, size }: { label: string; value: string; note?: string; size: string }) {
  return (
    <div className={`min-w-0 rounded-xl border border-zinc-200 px-3 py-1.5 dark:border-zinc-800 ${size}`}>
      <dt className="text-[11px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</dt>
      <dd className="text-sm font-medium break-words text-zinc-900 dark:text-zinc-100">
        {value}
        {note ? <span className="block text-[11px] leading-4 font-normal text-zinc-500 dark:text-zinc-400">{note}</span> : null}
      </dd>
    </div>
  );
}
