"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { JobDescriptionInput } from "@/components/resume/JobDescriptionInput";
import { Alert, FieldError, Spinner, buttonStyles, cx, inputStyles, labelStyles } from "@/components/resume/ui";
import { ClientApiError } from "@/lib/client/api";
import { errorMessage, request } from "@/lib/client/request";
import { MIN_JD_CHARS } from "@/lib/validation";
import type { ProcessingRun, ProcessingRunSummary, StepReadiness } from "@/types/processing";
import { ProcessingWorkflow } from "./ProcessingWorkflow";

const DRAFT_KEY = "processing:jd-draft";
const TITLE_DRAFT_KEY = "processing:title-draft";
const MAX_JOB_TITLE_CHARS = 200;
const CURRENT_RUN_KEY = "processing:current-run";
const POLL_MS = 1500;

function storageGet(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
function storageSet(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // storage unavailable: state simply won't survive navigation
  }
}

const noopSubscribe = () => () => {};

/** Render only in the browser (the workspace restores state from localStorage). */
export function ProcessingWorkspace() {
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return (
    // On wide screens the workspace fills exactly one viewport (minus the main
    // area's vertical padding); each column scrolls on its own, not the page.
    <div className="lg:flex lg:h-[calc(100dvh-3rem)] lg:flex-col">
      {/* Accessible page title without a visible header (keeps the workspace compact). */}
      <h1 className="sr-only">Resume Processing</h1>
      {isClient ? (
        <Workspace />
      ) : (
        <div className="flex items-center gap-2 text-sm text-zinc-500"><Spinner /> Loading…</div>
      )}
    </div>
  );
}

const STATUS_DOT = {
  pending: "bg-zinc-400",
  running: "bg-indigo-500 animate-pulse",
  completed: "bg-emerald-500",
  failed: "bg-red-500",
} as const;

function Workspace() {
  const [jobTitle, setJobTitle] = useState(() => storageGet(TITLE_DRAFT_KEY));
  const [jobDescription, setJobDescription] = useState(() => storageGet(DRAFT_KEY));
  const [titleError, setTitleError] = useState<string | null>(null);
  const [currentRunId, setCurrentRunId] = useState<string | null>(() => storageGet(CURRENT_RUN_KEY) || null);
  const [run, setRun] = useState<ProcessingRun | null>(null);
  const [runs, setRuns] = useState<ProcessingRunSummary[]>([]);
  const [steps, setSteps] = useState<StepReadiness[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [overviewLoaded, setOverviewLoaded] = useState(false);
  const [starting, setStarting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  /** Bumped to restart polling of the current run (e.g. after a retry). */
  const [pollNonce, setPollNonce] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const startingRef = useRef(false);

  const selectRun = useCallback((id: string | null) => {
    storageSet(CURRENT_RUN_KEY, id);
    setCurrentRunId(id);
    if (!id) setRun(null);
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const data = await request<{ runs: ProcessingRunSummary[]; steps: StepReadiness[]; problems: string[] }>("/api/processing");
      setRuns(data.runs);
      setSteps(data.steps);
      setProblems(data.problems);
    } catch (err) {
      setError(errorMessage(err, "Processing status could not be loaded."));
    } finally {
      setOverviewLoaded(true);
    }
  }, []);

  useEffect(() => {
    // Initial load from the API (an external system).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadOverview();
  }, [loadOverview]);

  // Load the selected run and poll it while it is processing.
  useEffect(() => {
    if (!currentRunId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      try {
        const { run: latest } = await request<{ run: ProcessingRun }>(`/api/processing/${currentRunId}`);
        if (cancelled) return;
        setRun(latest);
        if (latest.status === "running" || latest.status === "pending") {
          timer = setTimeout(poll, POLL_MS);
        } else {
          void loadOverview();
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ClientApiError && err.code === "NOT_FOUND") {
          selectRun(null);
        } else {
          setError(errorMessage(err, "Processing status could not be loaded."));
          timer = setTimeout(poll, POLL_MS * 3);
        }
      }
    }
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [currentRunId, pollNonce, loadOverview, selectRun]);

  function updateTitle(value: string) {
    setJobTitle(value);
    setTitleError(null);
    storageSet(TITLE_DRAFT_KEY, value);
  }

  function updateDraft(value: string) {
    setJobDescription(value);
    storageSet(DRAFT_KEY, value);
  }

  const isProcessing = run?.status === "running" || run?.status === "pending";

  async function start() {
    if (startingRef.current || isProcessing) return; // no duplicate submissions
    const title = jobTitle.trim();
    const text = jobDescription.trim();
    if (!title) {
      setTitleError("Enter the job title.");
      return setValidation("Enter the job title and paste the job description to process.");
    }
    if (!text) return setValidation("Paste the job description to process.");
    if (text.length < MIN_JD_CHARS) {
      return setValidation(`The job description looks incomplete (minimum ${MIN_JD_CHARS} characters). Paste the full posting.`);
    }
    setValidation(null);
    setError(null);
    startingRef.current = true;
    setStarting(true);
    try {
      const { run: created } = await request<{ run: ProcessingRun }>("/api/processing", {
        method: "POST",
        body: { jobTitle: title, jobDescription: text },
      });
      setRun(created);
      selectRun(created.id);
      void loadOverview();
    } catch (err) {
      if (err instanceof ClientApiError && err.code === "DUPLICATE_PROCESSING" && err.fields?.processingId) {
        selectRun(err.fields.processingId);
      } else if (err instanceof ClientApiError && err.code === "PRECONDITION_FAILED") {
        void loadOverview();
        setError(null);
      } else if (err instanceof ClientApiError && err.fields?.jobTitle) {
        setTitleError(err.fields.jobTitle);
        setError(err.message);
      } else {
        setError(errorMessage(err, "Processing could not be started."));
      }
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }

  async function retry() {
    if (!run || retrying) return;
    setRetrying(true);
    setError(null);
    try {
      const { run: updated } = await request<{ run: ProcessingRun }>(`/api/processing/${run.id}/retry`, { method: "POST" });
      setRun(updated);
      setPollNonce((n) => n + 1);
    } catch (err) {
      if (err instanceof ClientApiError && err.code === "PRECONDITION_FAILED") void loadOverview();
      setError(errorMessage(err, "Processing could not be retried."));
    } finally {
      setRetrying(false);
    }
  }

  async function deleteRun(id: string) {
    try {
      await request(`/api/processing/${id}`, { method: "DELETE" });
      if (id === currentRunId) selectRun(null);
      void loadOverview();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const ready = overviewLoaded && problems.length === 0;

  const setupAlert =
    overviewLoaded && problems.length > 0 ? (
      <Alert tone="warning" title="Setup needed before processing">
        <ul className="list-disc space-y-0.5 pl-5">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <Link href="/prompts" className="mt-2 inline-block font-semibold underline">
          Open Prompts
        </Link>
      </Alert>
    ) : null;

  return (
    <div className="grid gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      {/* Left: inputs, start, history */}
      <div className="flex min-w-0 flex-col gap-4 [scrollbar-width:thin] lg:min-h-0 lg:gap-3 lg:overflow-y-auto">
        <JobDescriptionInput
          value={jobDescription}
          onChange={updateDraft}
          disabled={starting}
          step={0}
          className="flex flex-col lg:flex-[1_0_auto] lg:p-4 lg:[&>header]:mb-3"
          heightClass="h-72 lg:h-auto lg:min-h-[6rem] lg:flex-1"
          title="Job information"
          canClear={Boolean(jobTitle || jobDescription)}
          onClear={() => {
            updateTitle("");
            updateDraft("");
          }}
          footer={
            <div className="mt-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                {steps.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                    <span className={cx("size-2 shrink-0 rounded-full", s.ready ? "bg-emerald-500" : "bg-amber-500")} aria-hidden />
                    Step {s.order}: {s.name}
                    <span className="sr-only">{s.ready ? "(ready)" : "(needs a prompt)"}</span>
                  </span>
                ))}
              </div>
              <div className="mt-2.5 flex gap-2">
                {run && !isProcessing ? (
                  <button type="button" className={buttonStyles.secondary} onClick={() => selectRun(null)}>
                    Clear results
                  </button>
                ) : null}
                <button
                  type="button"
                  className={cx(buttonStyles.primary, "flex-1")}
                  onClick={start}
                  disabled={starting || isProcessing || !ready}
                  title={!ready && overviewLoaded ? "Finish setup first" : undefined}
                >
                  {starting || isProcessing ? <Spinner /> : null}
                  {isProcessing ? "Processing…" : "Start Processing"}
                </button>
              </div>
              {validation ? <div className="mt-2.5"><Alert>{validation}</Alert></div> : null}
              {error ? <div className="mt-2.5"><Alert>{error}</Alert></div> : null}
            </div>
          }
          leading={
            <div className="mb-3">
              <label htmlFor="job-title" className={labelStyles}>
                Job title
              </label>
              <input
                id="job-title"
                className={inputStyles}
                value={jobTitle}
                onChange={(e) => updateTitle(e.target.value)}
                maxLength={MAX_JOB_TITLE_CHARS}
                placeholder="e.g. Senior Full Stack Engineer"
                disabled={starting}
                aria-invalid={Boolean(titleError)}
              />
              <FieldError message={titleError ?? undefined} />
            </div>
          }
        />


        <div className="shrink-0 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm lg:flex lg:min-h-[8.5rem] lg:shrink lg:flex-col lg:py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-2 text-sm font-semibold text-zinc-900 dark:text-zinc-50">Recent runs</h2>
          {runs.length === 0 ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">No processing runs yet.</p>
          ) : (
            <ul className="max-h-56 space-y-0.5 overflow-y-auto [scrollbar-width:thin] lg:max-h-none lg:min-h-0 lg:flex-1">
              {runs.map((r) => (
                <li key={r.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => selectRun(r.id)}
                    className={cx(
                      "flex min-w-0 flex-1 items-start gap-2 rounded-lg px-2 py-1.5 text-left transition",
                      r.id === currentRunId ? "bg-indigo-50 dark:bg-indigo-950/50" : "hover:bg-zinc-100 dark:hover:bg-zinc-800",
                    )}
                  >
                    <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", STATUS_DOT[r.status])} aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-zinc-800 dark:text-zinc-200">{r.jobTitleHint || "Untitled job"}</span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                        {r.status} · {new Date(r.createdAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}
                      </span>
                    </span>
                  </button>
                  {r.status !== "running" ? (
                    <button
                      type="button"
                      onClick={() => deleteRun(r.id)}
                      aria-label={`Delete run ${r.jobTitleHint}`}
                      className="rounded-md p-1 text-zinc-400 opacity-0 transition group-hover:opacity-100 hover:bg-zinc-100 hover:text-red-600 focus:opacity-100 dark:hover:bg-zinc-800"
                    >
                      <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                        <path fillRule="evenodd" d="M8.75 1A2.75 2.75 0 0 0 6 3.75v.44c-.8.08-1.58.2-2.36.35a.75.75 0 1 0 .27 1.47l.15-.03.84 10.5A2.75 2.75 0 0 0 7.64 19h4.72a2.75 2.75 0 0 0 2.74-2.52l.84-10.5.15.03a.75.75 0 0 0 .27-1.47A41 41 0 0 0 14 4.19v-.44A2.75 2.75 0 0 0 11.25 1h-2.5ZM10 4c.84 0 1.67.03 2.5.08v-.33c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.33C8.33 4.03 9.16 4 10 4ZM8.58 7.72a.75.75 0 0 0-1.5.06l.3 7.5a.75.75 0 1 0 1.5-.06l-.3-7.5Zm4.34.06a.75.75 0 1 0-1.5-.06l-.3 7.5a.75.75 0 1 0 1.5.06l.3-7.5Z" clipRule="evenodd" />
                      </svg>
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Right: setup status, step progress and results */}
      <div className="min-w-0 space-y-4 [scrollbar-width:thin] lg:min-h-0 lg:overflow-y-auto lg:pr-1">
        {setupAlert}
        {run ? (
          <ProcessingWorkflow run={run} onRetry={retry} retrying={retrying} />
        ) : currentRunId ? (
          <div className="flex items-center gap-2 text-sm text-zinc-500"><Spinner /> Loading processing run…</div>
        ) : (
          <div className="hidden h-full min-h-[16rem] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-white/50 px-6 text-center lg:flex dark:border-zinc-700 dark:bg-zinc-900/40">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Step progress and results appear here</p>
            <p className="mt-1 max-w-sm text-sm text-zinc-500 dark:text-zinc-400">
              Enter the job title and description, then click Start Processing, or open a run from Recent runs.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
