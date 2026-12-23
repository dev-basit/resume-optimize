"use client";

import { useState } from "react";
import { Spinner, cx } from "@/components/resume/ui";
import { errorMessage, request } from "@/lib/client/request";
import type { DocumentType, GeneratedDocumentStatus } from "@/types/documents";

const TYPES: { type: DocumentType; label: string; noun: string }[] = [
  { type: "resume", label: "Resume", noun: "resume" },
  { type: "cover_letter", label: "Cover Letter", noun: "cover letter" },
];

/**
 * Downloads a job's tailored resume / cover letter PDF, the same way the Generate
 * screen does: the PDF is rendered on the server from the stored tailored JSON
 * (only if it has not been rendered yet) and then served by the documents file
 * route as an attachment.
 */
export function JobDocumentDownloads({ runId }: { runId: string }) {
  const [busy, setBusy] = useState<DocumentType | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function download(type: DocumentType, noun: string) {
    setBusy(type);
    setError(null);
    try {
      const base = `/api/processing/${runId}/documents/${type}`;
      const { document: doc } = await request<{ document: GeneratedDocumentStatus }>(base);
      if (!doc.hasPdf) {
        if (!doc.hasJson) {
          setError(`No tailored ${noun} has been generated for this job.`);
          return;
        }
        await request<{ document: GeneratedDocumentStatus }>(base, { method: "POST" });
      }
      const link = window.document.createElement("a");
      // The file route is served no-store with an attachment disposition and file name.
      link.href = `${base}/file?download=1`;
      window.document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setError(errorMessage(err, `The ${noun} could not be downloaded.`));
    } finally {
      setBusy(null);
    }
  }

  return (
    // stopPropagation keeps a click from toggling the row's expansion.
    <div onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-col items-start gap-1.5">
        {TYPES.map(({ type, label, noun }) => (
          <button
            key={type}
            type="button"
            onClick={() => void download(type, noun)}
            disabled={busy !== null}
            title={`Download tailored ${noun}`}
            className={cx(
              "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition",
              "border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800",
              "disabled:cursor-not-allowed disabled:opacity-60",
            )}
          >
            {busy === type ? (
              <Spinner />
            ) : (
              <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                <path d="M10 1a.75.75 0 0 1 .75.75v8.19l2.72-2.72a.75.75 0 1 1 1.06 1.06l-4 4a.75.75 0 0 1-1.06 0l-4-4a.75.75 0 1 1 1.06-1.06l2.72 2.72V1.75A.75.75 0 0 1 10 1Z" />
                <path d="M3.5 13a.75.75 0 0 1 .75.75v1.5c0 .14.11.25.25.25h11a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 15.5 17h-11A1.75 1.75 0 0 1 2.75 15.25v-1.5A.75.75 0 0 1 3.5 13Z" />
              </svg>
            )}
            {label}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="mt-1.5 max-w-[14rem] text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
