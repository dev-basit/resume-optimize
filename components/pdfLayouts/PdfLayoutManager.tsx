"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { Alert, Chip, Spinner, buttonStyles } from "@/components/resume/ui";
import { readError } from "@/lib/client/api";
import { errorMessage, request } from "@/lib/client/request";
import type { DocumentType } from "@/types/documents";

interface PdfLayoutMeta {
  type: DocumentType;
  fileName: string;
  hasFile: boolean;
  notes: string;
  updatedAt: string | null;
}

const TITLE: Record<DocumentType, string> = { resume: "Resume layout", cover_letter: "Cover letter layout" };
const formatDate = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export function PdfLayoutManager() {
  const [layouts, setLayouts] = useState<PdfLayoutMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLayouts((await request<{ layouts: PdfLayoutMeta[] }>("/api/pdf-layouts")).layouts);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "PDF layouts could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <>
      <PageHeader
        title="PDF Layouts"
        description="Upload one reference PDF for the resume and one for the cover letter. They are used only as a reference for layout, formatting, structure and colors — never their content — when generated PDFs are produced from the fixed JSON schema."
      />

      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      {loading ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {layouts.map((layout) => (
            <LayoutCard key={layout.type} layout={layout} onChanged={load} onError={setError} />
          ))}
        </div>
      )}
    </>
  );
}

function LayoutCard({
  layout,
  onChanged,
  onError,
}: {
  layout: PdfLayoutMeta;
  onChanged: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`/api/pdf-layouts/${layout.type}`, { method: "PUT", body: form });
      if (!response.ok) throw await readError(response);
      await onChanged();
    } catch (err) {
      onError(errorMessage(err, "The PDF could not be uploaded."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await request(`/api/pdf-layouts/${layout.type}`, { method: "DELETE" });
      await onChanged();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">{TITLE[layout.type]}</h2>
        {layout.hasFile ? <Chip tone="success">Uploaded</Chip> : <Chip>None</Chip>}
      </div>

      <p className="mt-2 min-h-10 text-xs text-zinc-500 dark:text-zinc-400">
        {layout.hasFile ? (
          <>
            {layout.fileName || "reference.pdf"}
            {layout.updatedAt ? ` · updated ${formatDate(layout.updatedAt)}` : null}
          </>
        ) : (
          "No reference PDF uploaded yet."
        )}
      </p>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />

      <div className="mt-4 flex flex-wrap gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        <button type="button" className={buttonStyles.secondary} onClick={() => inputRef.current?.click()} disabled={busy}>
          {busy ? <Spinner /> : null}
          {layout.hasFile ? "Replace PDF" : "Upload PDF"}
        </button>
        {layout.hasFile ? (
          <>
            <a className={buttonStyles.ghost} href={`/api/pdf-layouts/${layout.type}/file`} target="_blank" rel="noopener noreferrer">
              View
            </a>
            <a className={buttonStyles.ghost} href={`/api/pdf-layouts/${layout.type}/file?download=1`}>
              Download
            </a>
            <button type="button" className={`${buttonStyles.ghost} text-red-600`} onClick={remove} disabled={busy}>
              Remove
            </button>
          </>
        ) : null}
      </div>
    </section>
  );
}
