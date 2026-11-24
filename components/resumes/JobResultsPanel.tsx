import Link from "next/link";
import { Chip } from "@/components/resume/ui";
import type { ProcessingRun } from "@/types/processing";

const STACK_STEP_ID = "stack_classification";

/** Scores at or above this are shown green; below it, red. */
const SCORE_THRESHOLD = 75;

function scoreColor(score: number): string {
  return score >= SCORE_THRESHOLD ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Whether a run has any saved results to show (a results step completed). */
export function hasJobResults(run: ProcessingRun): boolean {
  return run.steps.some((s) => (s.stepId === "tools_extraction" || s.stepId === STACK_STEP_ID) && s.status === "completed");
}

/** Saved results for a job: extracted technologies and resume stack classification. */
export function JobResultsPanel({ run }: { run: ProcessingRun }) {
  const { tools, resumeStacks, experienceYears } = run.results;
  // Display only: highest score first; hide stacks scored 0 or named "unknown".
  // The saved records and the complete Step 2 JSON are unchanged.
  const visibleStacks = resumeStacks
    .filter((s) => s.score > 0 && s.name.trim().toLowerCase() !== "unknown")
    .sort((a, b) => b.score - a.score);
  const hiddenStacks = resumeStacks.length - visibleStacks.length;
  const toolsStep = run.steps.find((s) => s.stepId === "tools_extraction");
  const stackStep = run.steps.find((s) => s.stepId === STACK_STEP_ID);
  const classification = (stackStep?.status === "completed" ? stackStep.output : null) as Record<string, unknown> | null;
  const frameworks =
    classification && typeof classification.frameworks === "object" && classification.frameworks !== null
      ? (classification.frameworks as Record<string, unknown>)
      : {};

  if (toolsStep?.status !== "completed" && stackStep?.status !== "completed") return null;

  return (
    <section aria-label="Job results" className="@container rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Job results</h3>
      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">Saved for this job. Complete JSON responses are available under each step.</p>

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

          <div>
            <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Resume stacks ({visibleStacks.length})
            </h4>
            {visibleStacks.length ? (
              <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {visibleStacks.map((s) => {
                  const fw = Array.isArray(frameworks[s.name]) ? (frameworks[s.name] as unknown[]).filter((f) => typeof f === "string") : [];
                  return (
                    <li key={s.name} className="px-3 py-2 text-sm">
                      {/* Score, stack name, and resume link on one line (wraps if needed). */}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span
                          className={`w-8 shrink-0 text-right font-semibold tabular-nums ${scoreColor(s.score)}`}
                          title={s.score >= SCORE_THRESHOLD ? `Score ${s.score} (${SCORE_THRESHOLD} or above)` : `Score ${s.score} (below ${SCORE_THRESHOLD})`}
                        >
                          {s.score}
                        </span>
                        <span className="min-w-0 break-all font-medium text-zinc-900 dark:text-zinc-100">{s.name}</span>
                        <span className="ml-auto shrink-0">
                          {s.resumeId ? (
                            <Chip tone="success">{s.resumeName ?? "Base resume"}</Chip>
                          ) : (
                            <Link
                              href="/resumes/library"
                              className="text-xs text-zinc-500 underline-offset-2 hover:underline dark:text-zinc-400"
                              title="No base resume with this stack label"
                            >
                              No base resume with this stack label
                            </Link>
                          )}
                        </span>
                      </div>
                      {fw.length ? (
                        <p className="mt-0.5 pl-[2.625rem] text-xs leading-5 text-zinc-500 dark:text-zinc-400">{(fw as string[]).join(", ")}</p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-zinc-500">
                {resumeStacks.length ? "No resume stacks with a score above 0." : "No resume stacks returned."}
              </p>
            )}
            {hiddenStacks > 0 ? (
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                {hiddenStacks} hidden (score 0 or unknown). The complete response is under Step 2 → View result.
              </p>
            ) : null}
          </div>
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
