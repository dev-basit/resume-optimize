import Link from "next/link";
import { Chip } from "@/components/resume/ui";
import type { ProcessingRun } from "@/types/processing";

const STACK_STEP_ID = "stack_classification";

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Saved results for a job: extracted technologies and resume stack classification. */
export function JobResultsPanel({ run }: { run: ProcessingRun }) {
  const { tools, resumeStacks, experienceYears } = run.results;
  const toolsStep = run.steps.find((s) => s.stepId === "tools_extraction");
  const stackStep = run.steps.find((s) => s.stepId === STACK_STEP_ID);
  const classification = (stackStep?.status === "completed" ? stackStep.output : null) as Record<string, unknown> | null;
  const frameworks =
    classification && typeof classification.frameworks === "object" && classification.frameworks !== null
      ? (classification.frameworks as Record<string, unknown>)
      : {};

  if (toolsStep?.status !== "completed" && stackStep?.status !== "completed") return null;

  return (
    <section aria-label="Job results" className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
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
          <dl className="grid gap-3 sm:grid-cols-3">
            <Fact label="Engineering domain" value={readString(classification?.engineering_domain) || "—"} />
            <Fact label="Role specialization" value={readString(classification?.role_specialization) || "—"} />
            <Fact label="Experience years" value={String(experienceYears)} />
          </dl>

          <div>
            <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Resume stacks ({resumeStacks.length})
            </h4>
            {resumeStacks.length ? (
              <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {resumeStacks.map((s) => {
                  const fw = Array.isArray(frameworks[s.name]) ? (frameworks[s.name] as unknown[]).filter((f) => typeof f === "string") : [];
                  return (
                    <li key={s.name} className="flex flex-wrap items-start gap-3 px-3 py-2.5 text-sm">
                      <span className="w-10 shrink-0 text-right font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{s.score}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-zinc-900 dark:text-zinc-100">{s.name}</p>
                        {fw.length ? <p className="text-xs text-zinc-500 dark:text-zinc-400">{(fw as string[]).join(", ")}</p> : null}
                      </div>
                      {s.resumeId ? (
                        <Chip tone="success">{s.resumeName ?? "Base resume"}</Chip>
                      ) : (
                        <Link href="/resumes/library" className="text-xs text-zinc-500 underline-offset-2 hover:underline dark:text-zinc-400">
                          No base resume with this stack label
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-zinc-500">No resume stacks returned.</p>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 px-3 py-2 dark:border-zinc-800">
      <dt className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">{value}</dd>
    </div>
  );
}
