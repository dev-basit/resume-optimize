"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, Chip, Spinner, buttonStyles, cx, inputStyles } from "@/components/resume/ui";
import { errorMessage, request } from "@/lib/client/request";
import type { ConnectionStatus, FollowUpContact, FollowUpType, JobFollowUpDetails, PersonJob } from "@/types/jobFollowUp";

/**
 * The full follow-up contacts UI for one job: LinkedIn and email contacts with
 * their connection status, person job, and the four follow-up attempts (date +
 * next update), plus add/edit/delete contact and set/clear attempt. This is the
 * single source of truth for that UI, rendered both inside the Job History
 * follow-up modal (`layout="tabs"`) and inline on the Follow-Up screen
 * (`layout="split"`), so the rows look and behave identically in both places.
 */

const ATTEMPTS = [1, 2, 3, 4] as const;

const TABS: { type: FollowUpType; label: string }[] = [
  { type: "LINKEDIN_MESSAGE", label: "LinkedIn Message" },
  { type: "EMAIL", label: "Email" },
];

const PERSON_JOBS: { value: PersonJob; label: string }[] = [
  { value: "RECRUITER", label: "Recruiter" },
  { value: "EMPLOYEE", label: "Employee" },
];

/** Recruiters first, then employees — matching the grouped display order. */
const PERSON_JOB_ORDER: Record<PersonJob, number> = { RECRUITER: 0, EMPLOYEE: 1 };

/** Colored badge distinguishing recruiters from employees. */
function PersonJobBadge({ value }: { value: PersonJob }) {
  return value === "RECRUITER" ? <Chip tone="accent">Recruiter</Chip> : <Chip tone="warning">Employee</Chip>;
}

/** Compact icon-only action button, so edit/delete sit snugly together. */
const iconActionButton =
  "rounded-lg p-1 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-60 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Today's local date as YYYY-MM-DD (for auto-dating a new attempt). */
function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Add `days` to a YYYY-MM-DD date (UTC math, DST-safe), returning YYYY-MM-DD. */
function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/** Format a YYYY-MM-DD date for display (medium, local). */
function formatYmd(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { dateStyle: "medium" });
}

/** Full update body for a contact, built from its current values plus overrides. */
function contactBody(
  c: FollowUpContact,
  override: Partial<{ profileUrl: string; email: string; connectionStatus: ConnectionStatus; personJob: PersonJob }> = {},
) {
  const personJob = override.personJob ?? c.personJob;
  if (c.type === "LINKEDIN_MESSAGE") {
    return {
      type: c.type,
      profileUrl: override.profileUrl ?? c.profileUrl ?? "",
      connectionStatus: override.connectionStatus ?? c.connectionStatus ?? "PENDING",
      personJob,
    };
  }
  return {
    type: c.type,
    email: override.email ?? c.email ?? "",
    personJob,
  };
}

const PencilIcon = () => (
  <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
    <path d="M13.586 3.586a2 2 0 1 1 2.828 2.828l-8.5 8.5a2 2 0 0 1-.878.508l-3.1.886a.75.75 0 0 1-.927-.927l.886-3.1a2 2 0 0 1 .508-.878l8.5-8.5Z" />
  </svg>
);
const TrashIcon = () => (
  <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
    <path fillRule="evenodd" d="M8.75 1a1 1 0 0 0-.96.73L7.42 3H4a1 1 0 0 0 0 2h.3l.74 10.4A2 2 0 0 0 7.04 17h5.92a2 2 0 0 0 2-1.6L15.7 5H16a1 1 0 1 0 0-2h-3.42l-.37-1.27A1 1 0 0 0 11.25 1h-2.5ZM9 7a.75.75 0 0 1 .75.75v5a.75.75 0 0 1-1.5 0v-5A.75.75 0 0 1 9 7Zm3 .75a.75.75 0 0 0-1.5 0v5a.75.75 0 0 0 1.5 0v-5Z" clipRule="evenodd" />
  </svg>
);
const ChevronIcon = ({ open }: { open: boolean }) => (
  <svg className={cx("size-4 transition", open && "rotate-180")} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
    <path fillRule="evenodd" d="M5.22 7.22a.75.75 0 0 1 1.06 0L10 10.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 8.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
  </svg>
);

// ---------------------------------------------------------------------------
// Contact list + rows
// ---------------------------------------------------------------------------

function ContactList({
  tab,
  contacts,
  disabled,
  saving,
  intervals,
  flat,
  onUpdate,
  onDelete,
  onSetAttempt,
  onClearAttempt,
}: {
  tab: FollowUpType;
  contacts: FollowUpContact[];
  disabled: boolean;
  saving: boolean;
  intervals: number[];
  /** Render without the outer box border (for the inline split layout). */
  flat?: boolean;
  onUpdate: (c: FollowUpContact, override?: object) => Promise<boolean>;
  onDelete: (c: FollowUpContact) => Promise<boolean>;
  onSetAttempt: (c: FollowUpContact, n: number, date: string) => Promise<boolean>;
  onClearAttempt: (c: FollowUpContact, n: number) => Promise<boolean>;
}) {
  if (contacts.length === 0) {
    const text = (
      <>
        {tab === "LINKEDIN_MESSAGE" ? "No LinkedIn contacts yet." : "No email contacts yet."}
        {!disabled ? " Add one above." : null}
      </>
    );
    return flat ? (
      <p className="px-1 py-4 text-sm text-zinc-500 dark:text-zinc-400">{text}</p>
    ) : (
      <div className="rounded-xl border border-dashed border-zinc-300 px-4 py-10 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
        {text}
      </div>
    );
  }
  return (
    <div className={cx(!flat && "overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800")}>
      <table className="w-full border-collapse text-left text-sm">
        <thead
          className={cx(
            "text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400",
            flat ? "border-b border-zinc-200 dark:border-zinc-800" : "bg-zinc-50 dark:bg-zinc-900/60",
          )}
        >
          <tr>
            <th className="px-3 py-2 font-medium">{tab === "LINKEDIN_MESSAGE" ? "Profile URL" : "Email"}</th>
            {tab === "LINKEDIN_MESSAGE" ? <th className="px-3 py-2 font-medium">Connection</th> : null}
            <th className="px-3 py-2 font-medium">Person Job</th>
            <th className="px-3 py-2 font-medium">Attempts</th>
            <th className="px-3 py-2 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {contacts.map((c) => (
            <ContactRow
              key={c.id}
              contact={c}
              disabled={disabled}
              saving={saving}
              intervals={intervals}
              flat={flat}
              onUpdate={onUpdate}
              onDelete={onDelete}
              onSetAttempt={onSetAttempt}
              onClearAttempt={onClearAttempt}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ContactRow({
  contact,
  disabled,
  saving,
  intervals,
  flat,
  onUpdate,
  onDelete,
  onSetAttempt,
  onClearAttempt,
}: {
  contact: FollowUpContact;
  disabled: boolean;
  saving: boolean;
  intervals: number[];
  /** Render the attempts sub-table without its own box border. */
  flat?: boolean;
  onUpdate: (c: FollowUpContact, override?: object) => Promise<boolean>;
  onDelete: (c: FollowUpContact) => Promise<boolean>;
  onSetAttempt: (c: FollowUpContact, n: number, date: string) => Promise<boolean>;
  onClearAttempt: (c: FollowUpContact, n: number) => Promise<boolean>;
}) {
  const isLinkedIn = contact.type === "LINKEDIN_MESSAGE";
  // Columns: [URL/email] [connection?] [person job] [attempts] [actions].
  const cols = isLinkedIn ? 5 : 4;

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftPersonJob, setDraftPersonJob] = useState<PersonJob>(contact.personJob);

  const value = isLinkedIn ? (contact.profileUrl ?? "") : (contact.email ?? "");
  const attemptCount = contact.tracks.length;

  // Attempts in order, and the next sequential slot to add (1..4) or null when full.
  const sortedTracks = [...contact.tracks].sort((a, b) => a.followUpNumber - b.followUpNumber);
  const nextNumber = ATTEMPTS.find((n) => !contact.tracks.some((t) => t.followUpNumber === n)) ?? null;
  const allDone = attemptCount >= ATTEMPTS.length;

  function startEdit() {
    setDraft(value);
    setDraftPersonJob(contact.personJob);
    setEditing(true);
  }
  async function saveEdit() {
    const override = isLinkedIn
      ? { profileUrl: draft.trim(), personJob: draftPersonJob }
      : { email: draft.trim(), personJob: draftPersonJob };
    if (await onUpdate(contact, override)) setEditing(false);
  }

  return (
    <>
      <tr className="align-top">
        <td className="px-3 py-2.5">
          {editing ? (
            <input
              className={inputStyles}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={isLinkedIn ? "https://www.linkedin.com/in/…" : "name@company.com"}
              type={isLinkedIn ? "url" : "email"}
              autoFocus
            />
          ) : isLinkedIn ? (
            <a
              href={contact.profileUrl ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              title={contact.profileUrl ?? undefined}
              className="inline-block max-w-[12rem] break-all text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400"
            >
              {contact.profileUrl && contact.profileUrl.length > 50
                ? `${contact.profileUrl.slice(0, 50)}...`
                : contact.profileUrl}
            </a>
          ) : (
            <span className="inline-block max-w-[12rem] break-all text-zinc-800 dark:text-zinc-200">{contact.email}</span>
          )}
        </td>

        {isLinkedIn ? (
          <td className="px-3 py-2.5">
            <select
              className={cx(inputStyles, "py-1.5")}
              value={contact.connectionStatus ?? "PENDING"}
              disabled={disabled || saving}
              onChange={(e) => void onUpdate(contact, { connectionStatus: e.target.value as ConnectionStatus })}
            >
              <option value="PENDING">Pending</option>
              <option value="ACCEPTED">Accepted</option>
            </select>
          </td>
        ) : null}

        <td className="px-3 py-2.5">
          {editing ? (
            <select
              className={cx(inputStyles, "py-1.5")}
              value={draftPersonJob}
              disabled={saving}
              onChange={(e) => setDraftPersonJob(e.target.value as PersonJob)}
            >
              {PERSON_JOBS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          ) : (
            <PersonJobBadge value={contact.personJob} />
          )}
        </td>

        <td className="px-3 py-2.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {attemptCount}/4 <ChevronIcon open={expanded} />
          </button>
        </td>

        <td className="px-3 py-2.5">
          <div className="flex items-center justify-end gap-0.5">
            {editing ? (
              <>
                <button type="button" className={buttonStyles.ghost} onClick={() => setEditing(false)} disabled={saving}>
                  Cancel
                </button>
                <button type="button" className={cx(buttonStyles.ghost, "text-indigo-600 dark:text-indigo-400")} onClick={() => void saveEdit()} disabled={saving}>
                  Save
                </button>
              </>
            ) : confirmDelete ? (
              <>
                <button type="button" className={buttonStyles.ghost} onClick={() => setConfirmDelete(false)} disabled={saving}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={cx(buttonStyles.ghost, "text-red-600 dark:text-red-400")}
                  onClick={() => void onDelete(contact)}
                  disabled={saving}
                >
                  Confirm
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-label="Edit contact"
                  title="Edit contact"
                  className={iconActionButton}
                  onClick={startEdit}
                  disabled={disabled || saving}
                >
                  <PencilIcon />
                </button>
                <button
                  type="button"
                  aria-label="Delete contact"
                  title="Delete contact"
                  className={cx(iconActionButton, "hover:text-red-600 dark:hover:text-red-400")}
                  onClick={() => setConfirmDelete(true)}
                  disabled={disabled || saving}
                >
                  <TrashIcon />
                </button>
              </>
            )}
          </div>
        </td>
      </tr>

      {expanded ? (
        <tr>
          <td colSpan={cols} className="bg-zinc-50/60 px-3 py-3 dark:bg-zinc-900/40">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Follow-up attempts
              </p>
              {allDone ? <Chip tone="success">All Follow-Ups Completed</Chip> : null}
            </div>

            {sortedTracks.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {disabled ? "No attempts recorded." : "No attempts yet. Add the first one below."}
              </p>
            ) : (
              <div className={cx(!flat && "overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800")}>
                <table className="w-full text-left text-xs">
                  <thead
                    className={cx(
                      "text-zinc-500 dark:text-zinc-400",
                      flat ? "border-b border-zinc-200 dark:border-zinc-800" : "bg-white dark:bg-zinc-950",
                    )}
                  >
                    <tr>
                      <th className="px-2.5 py-1.5 font-medium">Attempt</th>
                      <th className="px-2.5 py-1.5 font-medium">Attempt Date</th>
                      <th className="px-2.5 py-1.5 font-medium">Next Follow-Up Update</th>
                      <th className="px-2.5 py-1.5"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {sortedTracks.map((t) => {
                      // The first attempt's next follow-up is the same day (+0);
                      // the rest add their configured interval.
                      const interval = t.followUpNumber === 1 ? 0 : (intervals[t.followUpNumber - 1] ?? 0);
                      const next = t.followUpDate ? addDaysYmd(t.followUpDate, interval) : "";
                      return (
                        <tr key={t.followUpNumber} className={cx(!flat && "bg-white dark:bg-zinc-950")}>
                          <td className="px-2.5 py-1.5 font-medium text-zinc-700 dark:text-zinc-300">{t.followUpNumber}</td>
                          <td className="px-2.5 py-1.5">
                            <input
                              type="date"
                              className={cx(inputStyles, "py-1")}
                              value={t.followUpDate}
                              disabled={disabled || saving}
                              onChange={(e) => {
                                if (e.target.value) void onSetAttempt(contact, t.followUpNumber, e.target.value);
                              }}
                            />
                          </td>
                          <td className="px-2.5 py-1.5 text-zinc-600 dark:text-zinc-300">
                            {next ? (
                              <span className="whitespace-nowrap">
                                {formatYmd(next)}{" "}
                                <span className="text-zinc-400 dark:text-zinc-500">
                                  {interval === 0 ? "(same day)" : `(+${interval}d)`}
                                </span>
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-2.5 py-1.5 text-right">
                            <button
                              type="button"
                              className={buttonStyles.ghost}
                              onClick={() => void onClearAttempt(contact, t.followUpNumber)}
                              disabled={disabled || saving}
                            >
                              Clear
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {!disabled && nextNumber !== null ? (
              <button
                type="button"
                className={cx(buttonStyles.secondary, "mt-2")}
                onClick={() => void onSetAttempt(contact, nextNumber, todayYmd())}
                disabled={saving}
              >
                + Add Follow-Up {nextNumber} (today)
              </button>
            ) : null}
          </td>
        </tr>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Add-contact form
// ---------------------------------------------------------------------------

function AddContactForm({
  tab,
  saving,
  onCreate,
  flat,
}: {
  tab: FollowUpType;
  saving: boolean;
  onCreate: (body: unknown) => Promise<boolean>;
  /** Render without the boxed border (for the inline split layout). */
  flat?: boolean;
}) {
  const isLinkedIn = tab === "LINKEDIN_MESSAGE";
  const [value, setValue] = useState("");
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("PENDING");
  const [personJob, setPersonJob] = useState<PersonJob>("RECRUITER");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = isLinkedIn
      ? { type: tab, profileUrl: value.trim(), connectionStatus, personJob }
      : { type: tab, email: value.trim(), personJob };
    if (await onCreate(body)) {
      setValue("");
      setConnectionStatus("PENDING");
      setPersonJob("RECRUITER");
    }
  }

  return (
    <form
      onSubmit={submit}
      className={cx(
        "flex flex-wrap items-end gap-3",
        !flat && "rounded-xl border border-zinc-200 bg-zinc-50/50 p-3 dark:border-zinc-800 dark:bg-zinc-900/40",
      )}
    >
      <div className={cx("flex-1", flat ? "min-w-0" : "min-w-[14rem]")}>
        <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          {isLinkedIn ? "Profile URL" : "Email"}
        </label>
        <input
          className={inputStyles}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={isLinkedIn ? "https://www.linkedin.com/in/…" : "name@company.com"}
          type={isLinkedIn ? "url" : "email"}
          required
        />
      </div>

      {isLinkedIn ? (
        <div className={flat ? "w-32" : "w-40"}>
          <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Connection</label>
          <select className={inputStyles} value={connectionStatus} onChange={(e) => setConnectionStatus(e.target.value as ConnectionStatus)}>
            <option value="PENDING">Pending</option>
            <option value="ACCEPTED">Accepted</option>
          </select>
        </div>
      ) : null}

      <div className="w-40">
        <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Person Job</label>
        <select className={inputStyles} value={personJob} onChange={(e) => setPersonJob(e.target.value as PersonJob)}>
          {PERSON_JOBS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      <button type="submit" className={buttonStyles.primary} disabled={saving || !value.trim()}>
        {saving ? <Spinner /> : null}
        Add
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Panel: data + mutations, rendered as modal tabs or a side-by-side split.
// ---------------------------------------------------------------------------

export function FollowUpContactsPanel({
  jobHistoryId,
  active,
  layout = "tabs",
  onChange,
}: {
  jobHistoryId: string | null;
  /** When true, (re)load the job's follow-up details. */
  active: boolean;
  /** "tabs" = the modal's LinkedIn/Email tabs; "split" = both shown side by side. */
  layout?: "tabs" | "split";
  /** Fired after any successful mutation, so a parent list can refresh. */
  onChange?: () => void;
}) {
  const [details, setDetails] = useState<JobFollowUpDetails | null>(null);
  const [tab, setTab] = useState<FollowUpType>("LINKEDIN_MESSAGE");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!jobHistoryId) return;
      if (!silent) {
        // Full (re)open: show the spinner and reset to a clean starting view.
        setLoading(true);
        setTab("LINKEDIN_MESSAGE");
        setDetails(null);
      }
      setError(null);
      try {
        const { details } = await request<{ details: JobFollowUpDetails }>(`/api/job-history/${jobHistoryId}/follow-up`);
        setDetails(details);
      } catch (err) {
        setError(errorMessage(err, "Follow-up details could not be loaded."));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [jobHistoryId],
  );

  useEffect(() => {
    if (!active) return;
    // Loads from the API (an external system) when the panel becomes active.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [active, load]);

  /** Run a mutation, then silently refresh so the view matches the server. */
  const mutate = useCallback(
    async (fn: () => Promise<unknown>, fallback: string): Promise<boolean> => {
      setSaving(true);
      setError(null);
      try {
        await fn();
        await load(true);
        onChange?.();
        return true;
      } catch (err) {
        setError(errorMessage(err, fallback));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [load, onChange],
  );

  const disabled = !details?.followUp;
  const intervals = details?.followUpIntervals ?? [1, 4, 10, 16];
  const base = jobHistoryId ? `/api/job-history/${jobHistoryId}/follow-up` : "";

  const contactsFor = (type: FollowUpType) =>
    (details?.contacts ?? [])
      .filter((c) => c.type === type)
      .slice()
      .sort((a, b) => PERSON_JOB_ORDER[a.personJob] - PERSON_JOB_ORDER[b.personJob]);

  const createContact = (body: unknown) =>
    mutate(() => request(`${base}/contacts`, { method: "POST", body }), "The contact could not be added.");
  const updateContact = (contact: FollowUpContact, override = {}) =>
    mutate(
      () => request(`${base}/contacts/${contact.id}`, { method: "PATCH", body: contactBody(contact, override) }),
      "The contact could not be updated.",
    );
  const deleteContact = (contact: FollowUpContact) =>
    mutate(() => request(`${base}/contacts/${contact.id}`, { method: "DELETE" }), "The contact could not be deleted.");
  const setAttempt = (contact: FollowUpContact, n: number, followUpDate: string) =>
    mutate(
      () => request(`${base}/contacts/${contact.id}/tracks/${n}`, { method: "PUT", body: { followUpDate } }),
      "The follow-up date could not be saved.",
    );
  const clearAttempt = (contact: FollowUpContact, n: number) =>
    mutate(
      () => request(`${base}/contacts/${contact.id}/tracks/${n}`, { method: "DELETE" }),
      "The follow-up date could not be cleared.",
    );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-zinc-500 dark:text-zinc-400">
        <Spinner className="mr-2 size-5" /> Loading follow-up details…
      </div>
    );
  }

  // The split view sits inside the main jobs-table card, so its inner pieces are
  // rendered flat (no boxed borders) to avoid borders nested within borders. The
  // modal (tabs) keeps its original framing.
  const flat = layout === "split";
  const channelPanel = (type: FollowUpType) => (
    <>
      {!disabled ? <AddContactForm tab={type} saving={saving} onCreate={createContact} flat={flat} /> : null}
      <ContactList
        tab={type}
        contacts={contactsFor(type)}
        disabled={disabled}
        saving={saving}
        intervals={intervals}
        flat={flat}
        onUpdate={updateContact}
        onDelete={deleteContact}
        onSetAttempt={setAttempt}
        onClearAttempt={clearAttempt}
      />
    </>
  );

  return (
    <div className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}

      {disabled ? (
        <Alert tone="warning" title="Follow-ups are disabled for this job">
          Turn on the <span className="font-medium">Follow Up</span> toggle in the Job History table to add, edit, or
          remove contacts and follow-up dates. Existing records are preserved and shown below.
        </Alert>
      ) : null}

      {layout === "split" ? (
        <div className="grid grid-cols-1 gap-x-6 gap-y-6 md:grid-cols-2">
          {TABS.map((t, idx) => (
            <section
              key={t.type}
              className={cx("min-w-0 space-y-3", idx === 1 && "md:border-l md:border-zinc-200 md:pl-6 dark:md:border-zinc-800")}
            >
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  {t.label}
                </h4>
                <span className="text-xs font-medium text-zinc-400 dark:text-zinc-500">{contactsFor(t.type).length}</span>
              </div>
              {channelPanel(t.type)}
            </section>
          ))}
        </div>
      ) : (
        <>
          <div className="flex gap-1 border-b border-zinc-200 dark:border-zinc-800">
            {TABS.map((t) => {
              const count = (details?.contacts ?? []).filter((c) => c.type === t.type).length;
              const activeTab = tab === t.type;
              return (
                <button
                  key={t.type}
                  type="button"
                  onClick={() => setTab(t.type)}
                  className={cx(
                    "-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition",
                    activeTab
                      ? "border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400"
                      : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200",
                  )}
                >
                  {t.label}
                  {count > 0 ? (
                    <span className="ml-2 rounded-full bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {channelPanel(tab)}
        </>
      )}
    </div>
  );
}
