"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { Alert, Chip, FieldError, Spinner, buttonStyles, inputStyles, labelStyles } from "@/components/resume/ui";
import { JsonEditor, isValidJson, toEditableJson } from "@/components/ui/JsonEditor";
import { Modal } from "@/components/ui/Modal";
import { ClientApiError } from "@/lib/client/api";
import { errorMessage, request } from "@/lib/client/request";
import type { DocumentType } from "@/types/documents";
import type { DomainTemplate, EngineeringDomain } from "@/types/domain";

type Dialog =
  | { kind: "create" }
  | { kind: "editDomain"; domain: EngineeringDomain }
  | { kind: "template"; domain: EngineeringDomain; type: DocumentType }
  | { kind: "delete"; domain: EngineeringDomain }
  | null;

const TYPE_LABEL: Record<DocumentType, string> = { resume: "Base resume", cover_letter: "Base cover letter" };

export function EngineeringDomainManager() {
  const [domains, setDomains] = useState<EngineeringDomain[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDomains((await request<{ domains: EngineeringDomain[] }>("/api/engineering-domains")).domains);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Engineering domains could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function remove(domain: EngineeringDomain) {
    setBusyId(domain.id);
    try {
      await request(`/api/engineering-domains/${domain.id}`, { method: "DELETE" });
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
        title="Engineering Domains"
        description="Each domain keeps one base resume JSON and one base cover letter JSON. Step 3 and Step 4 pick the templates automatically from the engineering_domain in the Step 2 output."
        actions={
          <button type="button" className={buttonStyles.primary} onClick={() => setDialog({ kind: "create" })}>
            Add domain
          </button>
        }
      />

      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      {loading ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Domain</th>
                <th className="px-4 py-3 font-medium">Base resume JSON</th>
                <th className="px-4 py-3 font-medium">Base cover letter JSON</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {domains.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-zinc-900 dark:text-zinc-100">{d.label}</div>
                    <code className="text-xs text-zinc-500 dark:text-zinc-400">{d.name}</code>
                  </td>
                  {(["resume", "cover_letter"] as DocumentType[]).map((type) => (
                    <td key={type} className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {d.hasTemplate[type] ? <Chip tone="success">Set</Chip> : <Chip>Empty</Chip>}
                        <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "template", domain: d, type })}>
                          Edit
                        </button>
                      </div>
                    </td>
                  ))}
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "editDomain", domain: d })}>
                        Rename
                      </button>
                      <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "delete", domain: d })}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {domains.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-zinc-500">
                    No engineering domains yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={dialog?.kind === "create" || dialog?.kind === "editDomain"}
        title={dialog?.kind === "editDomain" ? "Rename domain" : "Add engineering domain"}
        onClose={closeDialog}
      >
        {dialog?.kind === "create" || dialog?.kind === "editDomain" ? (
          <DomainForm
            initial={dialog.kind === "editDomain" ? dialog.domain : undefined}
            onCancel={closeDialog}
            onSaved={async () => {
              setDialog(null);
              await load();
            }}
          />
        ) : null}
      </Modal>

      <Modal
        open={dialog?.kind === "template"}
        title={dialog?.kind === "template" ? `${TYPE_LABEL[dialog.type]} · ${dialog.domain.label}` : ""}
        onClose={closeDialog}
        wide
      >
        {dialog?.kind === "template" ? (
          <TemplateEditor
            domain={dialog.domain}
            type={dialog.type}
            onCancel={closeDialog}
            onSaved={async () => {
              setDialog(null);
              await load();
            }}
          />
        ) : null}
      </Modal>

      <Modal
        open={dialog?.kind === "delete"}
        title="Delete domain?"
        onClose={closeDialog}
        footer={
          dialog?.kind === "delete" ? (
            <>
              <button type="button" className={buttonStyles.secondary} onClick={closeDialog}>
                Cancel
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-60"
                onClick={() => remove(dialog.domain)}
                disabled={busyId === dialog.domain.id}
              >
                {busyId === dialog.domain.id ? <Spinner /> : null}
                Delete
              </button>
            </>
          ) : null
        }
      >
        {dialog?.kind === "delete" ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            “{dialog.domain.label}” and its base resume / cover letter JSON will be permanently deleted.
          </p>
        ) : null}
      </Modal>
    </>
  );
}

function DomainForm({ initial, onSaved, onCancel }: { initial?: EngineeringDomain; onSaved: () => void; onCancel: () => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [label, setLabel] = useState(initial?.label ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (initial) await request(`/api/engineering-domains/${initial.id}`, { method: "PUT", body: { name, label } });
      else await request("/api/engineering-domains", { method: "POST", body: { name, label } });
      onSaved();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "The domain could not be saved.");
      setFields(err instanceof ClientApiError ? err.fields ?? {} : {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={save}>
      <div>
        <label className={labelStyles} htmlFor="domain-name">
          Name (match key)
        </label>
        <input
          id="domain-name"
          className={inputStyles}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. full_stack_engineering"
        />
        <p className="mt-1 text-xs text-zinc-500">Normalized to a snake_case key and matched against Step 2’s engineering_domain.</p>
        <FieldError message={fields.name} />
      </div>
      <div>
        <label className={labelStyles} htmlFor="domain-label">
          Label <span className="font-normal text-zinc-400">(optional)</span>
        </label>
        <input id="domain-label" className={inputStyles} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Full Stack Engineering" />
      </div>

      {error ? <Alert>{error}</Alert> : null}

      <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <button type="button" className={buttonStyles.secondary} onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className={buttonStyles.primary} disabled={saving}>
          {saving ? <Spinner /> : null}
          {initial ? "Save" : "Add domain"}
        </button>
      </div>
    </form>
  );
}

function TemplateEditor({
  domain,
  type,
  onSaved,
  onCancel,
}: {
  domain: EngineeringDomain;
  type: DocumentType;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [content, setContent] = useState("{}");
  const [loading, setLoading] = useState(true);
  const [exists, setExists] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    request<{ templates: DomainTemplate[] }>(`/api/engineering-domains/${domain.id}`)
      .then((data) => {
        if (!active) return;
        const template = data.templates.find((t) => t.type === type);
        setExists(Boolean(template));
        setContent(toEditableJson(template?.content ?? {}));
      })
      .catch((err) => active && setError(errorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [domain.id, type]);

  async function save() {
    if (!isValidJson(content)) {
      setError("The template is not valid JSON.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await request(`/api/engineering-domains/${domain.id}/templates`, { method: "PUT", body: { type, content } });
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "The template could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  async function clearTemplate() {
    setSaving(true);
    setError(null);
    try {
      await request(`/api/engineering-domains/${domain.id}/templates?type=${type}`, { method: "DELETE" });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-zinc-500">Loading…</p>;

  return (
    <div className="space-y-4">
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Keep the schema, keys and section headings fixed — only the content changes. This JSON is the template Step{" "}
        {type === "resume" ? "3" : "4"} tailors to the job.
      </p>
      <JsonEditor value={content} onChange={setContent} rows={18} disabled={saving} id={`template-${type}`} />

      {error ? <Alert>{error}</Alert> : null}

      <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        {exists ? (
          <button type="button" className={`${buttonStyles.ghost} mr-auto text-red-600`} onClick={clearTemplate} disabled={saving}>
            Clear
          </button>
        ) : null}
        <button type="button" className={buttonStyles.secondary} onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="button" className={buttonStyles.primary} onClick={save} disabled={saving}>
          {saving ? <Spinner /> : null}
          Save template
        </button>
      </div>
    </div>
  );
}
