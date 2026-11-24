"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { ResumeUpload, type UploadedFileInfo } from "@/components/resume/ResumeUpload";
import { Alert, Chip, FieldError, Spinner, Toggle, buttonStyles, inputStyles, labelStyles } from "@/components/resume/ui";
import { Modal } from "@/components/ui/Modal";
import { ClientApiError } from "@/lib/client/api";
import { errorMessage, request } from "@/lib/client/request";
import { fileKindFromName } from "@/lib/validation";
import type { BaseResume, BaseResumeInput } from "@/types/resume";

type Dialog = { kind: "create" } | { kind: "edit"; resume: BaseResume } | { kind: "view"; resume: BaseResume } | { kind: "delete"; resume: BaseResume } | null;

const formatDate = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function toInput(resume: BaseResume): BaseResumeInput {
  return {
    name: resume.name,
    stack: resume.stack,
    sourceType: resume.sourceType,
    sourceFileName: resume.sourceFileName,
    content: resume.content,
    active: resume.active,
  };
}

export function ResumeLibrary() {
  const [resumes, setResumes] = useState<BaseResume[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setResumes((await request<{ resumes: BaseResume[] }>("/api/resumes")).resumes);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Resumes could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial load from the API (an external system).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function setActive(resume: BaseResume, active: boolean) {
    setBusyId(resume.id);
    try {
      await request(`/api/resumes/${resume.id}`, { method: "PUT", body: { ...toInput(resume), active } });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(resume: BaseResume) {
    setBusyId(resume.id);
    try {
      await request(`/api/resumes/${resume.id}`, { method: "DELETE" });
      setDialog(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  const closeDialog = useCallback(() => setDialog(null), []);

  return (
    <>
      <PageHeader
        title="Base Resumes"
        description="Keep one base resume per specialization or profile. Active resumes are offered to the classification step; each resume is stored independently."
        actions={
          <button type="button" className={buttonStyles.primary} onClick={() => setDialog({ kind: "create" })}>
            Add resume
          </button>
        }
      />

      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-zinc-500"><Spinner /> Loading resumes…</div>
      ) : resumes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-12 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">No base resumes yet</p>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Add a resume for each stack or profile you apply with.</p>
          <button type="button" className={`${buttonStyles.primary} mt-4`} onClick={() => setDialog({ kind: "create" })}>
            Add resume
          </button>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {resumes.map((r) => (
            <li key={r.id} className="flex flex-col rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <button type="button" onClick={() => setDialog({ kind: "view", resume: r })} className="truncate text-left text-sm font-semibold text-zinc-900 hover:text-indigo-600 dark:text-zinc-100 dark:hover:text-indigo-300">
                    {r.name}
                  </button>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {r.stack ? <Chip tone="accent">{r.stack}</Chip> : <Chip>No stack label</Chip>}
                    {r.active ? <Chip tone="success">Active</Chip> : <Chip>Inactive</Chip>}
                  </div>
                </div>
                <Toggle checked={r.active} onChange={(v) => setActive(r, v)} disabled={busyId === r.id} label={`${r.active ? "Deactivate" : "Activate"} ${r.name}`} />
              </div>
              <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                {r.sourceType === "paste" ? "Pasted text" : r.sourceFileName || r.sourceType.toUpperCase()} · {r.content.length.toLocaleString()} characters · updated {formatDate(r.updatedAt)}
              </p>
              <div className="mt-4 flex gap-1 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "view", resume: r })}>View</button>
                <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "edit", resume: r })}>Edit</button>
                <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "delete", resume: r })}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal open={dialog?.kind === "create" || dialog?.kind === "edit"} title={dialog?.kind === "edit" ? "Edit resume" : "Add resume"} onClose={closeDialog} wide>
        {dialog?.kind === "create" || dialog?.kind === "edit" ? (
          <ResumeForm
            initial={dialog.kind === "edit" ? dialog.resume : undefined}
            onCancel={closeDialog}
            onSaved={async () => {
              setDialog(null);
              await load();
            }}
          />
        ) : null}
      </Modal>

      <Modal
        open={dialog?.kind === "view"}
        title={dialog?.kind === "view" ? dialog.resume.name : ""}
        onClose={closeDialog}
        wide
        footer={dialog?.kind === "view" ? <button type="button" className={buttonStyles.primary} onClick={() => setDialog({ kind: "edit", resume: dialog.resume })}>Edit</button> : null}
      >
        {dialog?.kind === "view" ? (
          <div className="space-y-3 text-sm">
            <p className="text-zinc-500 dark:text-zinc-400">
              Stack: <span className="font-medium text-zinc-900 dark:text-zinc-100">{dialog.resume.stack || "—"}</span> · Created {formatDate(dialog.resume.createdAt)} · Updated {formatDate(dialog.resume.updatedAt)}
            </p>
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-5 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {dialog.resume.content}
            </pre>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={dialog?.kind === "delete"}
        title="Delete resume?"
        onClose={closeDialog}
        footer={
          dialog?.kind === "delete" ? (
            <>
              <button type="button" className={buttonStyles.secondary} onClick={closeDialog}>Cancel</button>
              <button type="button" className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-60" onClick={() => remove(dialog.resume)} disabled={busyId === dialog.resume.id}>
                {busyId === dialog.resume.id ? <Spinner /> : null}
                Delete
              </button>
            </>
          ) : null
        }
      >
        {dialog?.kind === "delete" ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            “{dialog.resume.name}” will be permanently deleted. Other resumes are not affected. To keep it but exclude it
            from processing, deactivate it instead.
          </p>
        ) : null}
      </Modal>
    </>
  );
}

function ResumeForm({ initial, onSaved, onCancel }: { initial?: BaseResume; onSaved: () => void; onCancel: () => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [stack, setStack] = useState(initial?.stack ?? "");
  const [active, setActive] = useState(initial?.active ?? true);
  const [content, setContent] = useState(initial?.content ?? "");
  const [file, setFile] = useState<UploadedFileInfo | null>(
    initial && initial.sourceType !== "paste" && initial.sourceFileName ? { name: initial.sourceFileName } : null,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function save() {
    setSaving(true);
    setError(null);
    const sourceType: BaseResumeInput["sourceType"] = file ? (fileKindFromName(file.name) ?? "txt") : "paste";
    const body: BaseResumeInput = { name, stack, active, content, sourceType, sourceFileName: file?.name ?? "" };
    try {
      if (initial) await request(`/api/resumes/${initial.id}`, { method: "PUT", body });
      else await request("/api/resumes", { method: "POST", body });
      onSaved();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "The resume could not be saved.");
      setFields(err instanceof ClientApiError ? (err.fields ?? {}) : {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelStyles} htmlFor="resume-name">Resume name</label>
          <input id="resume-name" className={inputStyles} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Backend – Python" maxLength={120} required />
          <FieldError message={fields.name} />
        </div>
        <div>
          <label className={labelStyles} htmlFor="resume-stack">Stack / category <span className="font-normal text-zinc-400">(optional)</span></label>
          <input id="resume-stack" className={inputStyles} value={stack} onChange={(e) => setStack(e.target.value)} placeholder="The label your classification prompt uses" maxLength={120} />
          <FieldError message={fields.stack} />
        </div>
      </div>

      <ResumeUpload
        text={content}
        onTextChange={setContent}
        file={file}
        onFileChange={setFile}
        disabled={saving}
        step={0}
        title="Resume content"
        description="Upload a PDF, DOCX, or TXT (text is extracted) or paste the text. Replacing it only affects this resume."
      />
      <FieldError message={fields.content} />

      <label className="flex items-center gap-3 text-sm text-zinc-800 dark:text-zinc-200">
        <Toggle checked={active} onChange={setActive} label="Active" />
        Active <span className="text-xs text-zinc-500">(offered to processing)</span>
      </label>

      {error ? <Alert>{error}</Alert> : null}

      <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <button type="button" className={buttonStyles.secondary} onClick={onCancel} disabled={saving}>Cancel</button>
        <button type="submit" className={buttonStyles.primary} disabled={saving}>
          {saving ? <Spinner /> : null}
          {initial ? "Save changes" : "Add resume"}
        </button>
      </div>
    </form>
  );
}
