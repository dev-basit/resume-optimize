"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Chip, Spinner, buttonStyles, cx } from "@/components/resume/ui";
import { errorMessage, request } from "@/lib/client/request";
import type { DocumentType, GeneratedDocumentStatus } from "@/types/documents";
import type { ProcessingRun } from "@/types/processing";

const STEP_FOR: Record<DocumentType, string> = {
  resume: "tailored_resume",
  cover_letter: "tailored_cover_letter",
};
const TITLE: Record<DocumentType, string> = { resume: "Tailored Resume PDF", cover_letter: "Tailored Cover Letter PDF" };
const SHORT: Record<DocumentType, string> = { resume: "Resume PDF", cover_letter: "Cover letter PDF" };
const STEP_NUMBER: Record<DocumentType, string> = { resume: "3", cover_letter: "4" };
const TYPES: DocumentType[] = ["resume", "cover_letter"];

interface DocState {
  type: DocumentType;
  jsonReady: boolean;
  hasPdf: boolean;
  fileName: string;
  generating: boolean;
  error: string | null;
  /** Bumped on each render so the preview/download reflect the latest PDF. */
  nonce: number;
}

export interface GeneratedDocs {
  runId: string;
  docs: Record<DocumentType, DocState>;
  regenerate: (type: DocumentType) => void;
}

function stepCompleted(run: ProcessingRun, stepId: string): boolean {
  return run.steps.some((s) => s.stepId === stepId && s.status === "completed");
}

function initial(): Record<DocumentType, DocState> {
  const make = (type: DocumentType): DocState => ({
    type,
    jsonReady: false,
    hasPdf: false,
    fileName: "",
    generating: false,
    error: null,
    nonce: 0,
  });
  return { resume: make("resume"), cover_letter: make("cover_letter") };
}

/**
 * Manages Part B for a run: once Step 3 / Step 4 have produced the tailored JSON,
 * the PDF is rendered on the server (no AI) and shown for view/download. Call
 * once per run and share the result between the header buttons and the panel.
 */
export function useGeneratedDocuments(run: ProcessingRun): GeneratedDocs {
  const runId = run.id;
  const resumeReady = stepCompleted(run, STEP_FOR.resume);
  const coverReady = stepCompleted(run, STEP_FOR.cover_letter);
  const [docs, setDocs] = useState<Record<DocumentType, DocState>>(initial);
  const triggered = useRef<Record<string, boolean>>({});

  useEffect(() => {
    setDocs(initial());
    triggered.current = {};
  }, [runId]);

  const generate = useCallback(
    async (type: DocumentType) => {
      setDocs((prev) => ({ ...prev, [type]: { ...prev[type], generating: true, error: null } }));
      try {
        const { document } = await request<{ document: GeneratedDocumentStatus }>(
          `/api/processing/${runId}/documents/${type}`,
          { method: "POST" },
        );
        setDocs((prev) => ({
          ...prev,
          [type]: {
            ...prev[type],
            hasPdf: document.hasPdf,
            fileName: document.fileName,
            generating: false,
            nonce: prev[type].nonce + 1,
          },
        }));
      } catch (err) {
        setDocs((prev) => ({
          ...prev,
          [type]: { ...prev[type], generating: false, error: errorMessage(err, "The PDF could not be generated.") },
        }));
      }
    },
    [runId],
  );

  const ready: Record<DocumentType, boolean> = { resume: resumeReady, cover_letter: coverReady };

  useEffect(() => {
    if (!resumeReady && !coverReady) return;
    let cancelled = false;
    (async () => {
      try {
        const { documents } = await request<{ documents: GeneratedDocumentStatus[] }>(`/api/processing/${runId}/documents`);
        if (cancelled) return;
        setDocs((prev) => {
          const next = { ...prev };
          for (const d of documents) {
            next[d.type] = { ...next[d.type], jsonReady: ready[d.type], hasPdf: d.hasPdf, fileName: d.fileName };
          }
          return next;
        });
        for (const d of documents) {
          const key = `${runId}:${d.type}`;
          // Auto-generate once per run+type when the JSON exists but no PDF yet.
          if (ready[d.type] && !d.hasPdf && !triggered.current[key]) {
            triggered.current[key] = true;
            void generate(d.type);
          }
        }
      } catch {
        // Leave buttons disabled; the panel still shows status.
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, resumeReady, coverReady, generate]);

  return { runId, docs, regenerate: generate };
}

function fileUrl(runId: string, doc: DocState, download: boolean): string {
  return `/api/processing/${runId}/documents/${doc.type}/file?v=${doc.nonce}${download ? "&download=1" : ""}`;
}

/** Compact download buttons for the second-column header. Always shown, disabled until ready. */
export function DocumentHeaderButtons({ state }: { state: GeneratedDocs }) {
  return (
    <>
      {TYPES.map((type) => {
        const doc = state.docs[type];
        const label = SHORT[type];
        if (doc.generating) {
          return (
            <button key={type} type="button" disabled className={buttonStyles.secondary}>
              <Spinner /> {label}
            </button>
          );
        }
        if (!doc.hasPdf) {
          return (
            <button key={type} type="button" disabled className={buttonStyles.secondary} title={doc.jsonReady ? "Preparing…" : `Available after Step ${STEP_NUMBER[type]}`}>
              {label}
            </button>
          );
        }
        return (
          <a key={type} className={buttonStyles.secondary} href={fileUrl(state.runId, doc, true)}>
            <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
              <path d="M10 1a.75.75 0 0 1 .75.75v8.19l2.72-2.72a.75.75 0 1 1 1.06 1.06l-4 4a.75.75 0 0 1-1.06 0l-4-4a.75.75 0 1 1 1.06-1.06l2.72 2.72V1.75A.75.75 0 0 1 10 1Z" />
              <path d="M3.5 13a.75.75 0 0 1 .75.75v1.5c0 .14.11.25.25.25h11a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 15.5 17h-11A1.75 1.75 0 0 1 2.75 15.25v-1.5A.75.75 0 0 1 3.5 13Z" />
            </svg>
            {label}
          </a>
        );
      })}
    </>
  );
}

/** Full panel shown after the steps: status, loader, preview, and view/download. */
export function GeneratedDocumentsPanel({ state }: { state: GeneratedDocs }) {
  return (
    <section aria-label="Generated documents" className="space-y-3">
      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Generated documents</h3>
      {TYPES.map((type) => (
        <DocumentCard key={type} runId={state.runId} doc={state.docs[type]} onRegenerate={() => state.regenerate(type)} />
      ))}
    </section>
  );
}

function DocumentCard({ runId, doc, onRegenerate }: { runId: string; doc: DocState; onRegenerate: () => void }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">{TITLE[doc.type]}</h4>
        {doc.generating ? (
          <Chip tone="accent">Generating…</Chip>
        ) : doc.hasPdf ? (
          <Chip tone="success">Ready</Chip>
        ) : doc.jsonReady ? (
          <Chip tone="warning">Pending</Chip>
        ) : (
          <Chip>Waiting for Step {STEP_NUMBER[doc.type]}</Chip>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {doc.hasPdf ? (
          <>
            <a className={buttonStyles.secondary} href={fileUrl(runId, doc, false)} target="_blank" rel="noopener noreferrer">
              View
            </a>
            <a className={buttonStyles.primary} href={fileUrl(runId, doc, true)}>
              Download
            </a>
            <button type="button" className={buttonStyles.ghost} onClick={onRegenerate} disabled={doc.generating}>
              Regenerate
            </button>
          </>
        ) : (
          <>
            <button type="button" className={buttonStyles.secondary} disabled>
              View
            </button>
            <button type="button" className={buttonStyles.primary} disabled>
              {doc.generating ? <Spinner /> : null}
              Download
            </button>
          </>
        )}
      </div>

      {doc.generating ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
          <Spinner /> Rendering the PDF…
        </p>
      ) : null}

      {doc.error ? <div className="mt-3"><Alert>{doc.error}</Alert></div> : null}

      {doc.hasPdf ? (
        <iframe
          key={doc.nonce}
          title={TITLE[doc.type]}
          src={fileUrl(runId, doc, false)}
          className={cx("mt-3 h-96 w-full rounded-xl border border-zinc-200 dark:border-zinc-800")}
        />
      ) : !doc.generating && !doc.error ? (
        <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
          {doc.jsonReady ? "Preparing the PDF…" : `The PDF appears here once Step ${STEP_NUMBER[doc.type]} completes.`}
        </p>
      ) : null}
    </div>
  );
}
