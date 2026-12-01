"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { Alert, FieldError, Spinner, buttonStyles, inputStyles, labelStyles } from "@/components/resume/ui";
import { JsonEditor, isValidJson, toEditableJson } from "@/components/ui/JsonEditor";
import { Modal } from "@/components/ui/Modal";
import { ClientApiError } from "@/lib/client/api";
import { errorMessage, request } from "@/lib/client/request";
import type { Profile } from "@/types/profile";

type Dialog = { kind: "create" } | { kind: "edit"; profile: Profile } | { kind: "delete"; profile: Profile } | null;

const formatDate = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export function ProfileManager() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setProfiles((await request<{ profiles: Profile[] }>("/api/profiles")).profiles);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Profiles could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function remove(profile: Profile) {
    setBusyId(profile.id);
    try {
      await request(`/api/profiles/${profile.id}`, { method: "DELETE" });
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
        title="Profiles"
        description="Each profile has a login and one centralized profile JSON used for every tailored resume and cover letter."
        actions={
          <button type="button" className={buttonStyles.primary} onClick={() => setDialog({ kind: "create" })}>
            Add profile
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
                <th className="px-4 py-3 font-medium">Username</th>
                <th className="px-4 py-3 font-medium">Profile JSON</th>
                <th className="px-4 py-3 font-medium">Updated</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {profiles.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">{p.username}</td>
                  <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400">
                    {Object.keys((p.profileInfo as Record<string, unknown>) ?? {}).length
                      ? `${Object.keys(p.profileInfo as Record<string, unknown>).length} keys`
                      : "empty"}
                  </td>
                  <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400">{formatDate(p.updatedAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "edit", profile: p })}>
                        Edit
                      </button>
                      <button type="button" className={buttonStyles.ghost} onClick={() => setDialog({ kind: "delete", profile: p })}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {profiles.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-zinc-500">
                    No profiles yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={dialog?.kind === "create" || dialog?.kind === "edit"}
        title={dialog?.kind === "edit" ? "Edit profile" : "Add profile"}
        onClose={closeDialog}
        wide
      >
        {dialog?.kind === "create" || dialog?.kind === "edit" ? (
          <ProfileForm
            initial={dialog.kind === "edit" ? dialog.profile : undefined}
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
        title="Delete profile?"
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
                onClick={() => remove(dialog.profile)}
                disabled={busyId === dialog.profile.id}
              >
                {busyId === dialog.profile.id ? <Spinner /> : null}
                Delete
              </button>
            </>
          ) : null
        }
      >
        {dialog?.kind === "delete" ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-300">“{dialog.profile.username}” will be permanently deleted.</p>
        ) : null}
      </Modal>
    </>
  );
}

function ProfileForm({ initial, onSaved, onCancel }: { initial?: Profile; onSaved: () => void; onCancel: () => void }) {
  const [username, setUsername] = useState(initial?.username ?? "");
  const [password, setPassword] = useState("");
  const [profileInfo, setProfileInfo] = useState(initial ? toEditableJson(initial.profileInfo) : "{\n  \n}");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!isValidJson(profileInfo)) {
      setError("Profile JSON is not valid JSON.");
      return;
    }
    setSaving(true);
    setError(null);
    const body: Record<string, unknown> = { username, profileInfo };
    if (password) body.password = password;
    try {
      if (initial) await request(`/api/profiles/${initial.id}`, { method: "PUT", body });
      else await request("/api/profiles", { method: "POST", body });
      onSaved();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "The profile could not be saved.");
      setFields(err instanceof ClientApiError ? err.fields ?? {} : {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={save}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelStyles} htmlFor="profile-username">
            Username
          </label>
          <input id="profile-username" className={inputStyles} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
          <FieldError message={fields.username} />
        </div>
        <div>
          <label className={labelStyles} htmlFor="profile-password">
            Password {initial ? <span className="font-normal text-zinc-400">(leave blank to keep current)</span> : null}
          </label>
          <input
            id="profile-password"
            type="password"
            className={inputStyles}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            placeholder={initial ? "••••••••" : ""}
          />
          <FieldError message={fields.password} />
        </div>
      </div>

      <div>
        <label className={labelStyles}>Centralized profile JSON</label>
        <JsonEditor value={profileInfo} onChange={setProfileInfo} rows={14} disabled={saving} id="profile-info-json" />
        <FieldError message={fields.profileInfo} />
      </div>

      {error ? <Alert>{error}</Alert> : null}

      <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <button type="button" className={buttonStyles.secondary} onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className={buttonStyles.primary} disabled={saving}>
          {saving ? <Spinner /> : null}
          {initial ? "Save changes" : "Add profile"}
        </button>
      </div>
    </form>
  );
}
